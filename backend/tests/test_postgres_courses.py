"""Real PostgreSQL course lifecycle and cross-course authorization regressions."""
import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.api.dependencies import get_storage_service
from app.core.config import settings
from app.core.enums import UserRole
from app.core.security import hash_password
from tests.identity_helpers import authenticated_token
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.course import CourseEnrollment
from app.models.download_history import DownloadHistory
from app.models.resource_view_history import ResourceViewHistory
from app.models.teaching import ResourceQuestion
from app.models.user import User
from app.services.storage import LocalStorageService

pytestmark = [pytest.mark.postgres, pytest.mark.skipif(not settings.test_database_url, reason="Dedicated PostgreSQL test database required")]
PASSWORD = "CourseTestPassword123!"
PASSWORD_HASH = hash_password(PASSWORD)
PDF = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF"


@pytest.fixture
def course_context(tmp_path):
    target, development = make_url(settings.test_database_url), make_url(settings.database_url)
    identity = lambda url: (url.host, url.port or 5432, url.database)
    assert target.get_backend_name() == "postgresql"
    assert "test" in (target.database or "").lower() and identity(target) != identity(development)
    engine = create_engine(target)
    with engine.connect() as connection:
        transaction = connection.begin()
        Base.metadata.create_all(connection)
        with Session(connection, expire_on_commit=False, join_transaction_mode="create_savepoint") as db:
            app.dependency_overrides[get_db] = lambda: db
            app.dependency_overrides[get_storage_service] = lambda: LocalStorageService(tmp_path / "private")
            suffix = uuid4().hex[:10]
            ctx = SimpleNamespace(db=db, suffix=suffix, users={})
            for name, role in (("admin", UserRole.ADMIN), ("teacher", UserRole.LECTURER),
                               ("other_teacher", UserRole.LECTURER), ("student", UserRole.STUDENT),
                               ("outsider", UserRole.STUDENT), ("second", UserRole.STUDENT)):
                row = User(full_name=name.replace("_", " ").title(), email=f"{name}-{suffix}@example.edu",
                           hashed_password=PASSWORD_HASH, role=role, is_active=True)
                db.add(row)
                db.flush()
                ctx.users[name] = row
            db.commit()

            def request(method, path, actor="admin", **kwargs):
                headers = {} if actor is None else {"Authorization": "Bearer " + authenticated_token(ctx.users[actor])}
                async def send():
                    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                        return await client.request(method, "/api/v1" + path, headers=headers, **kwargs)
                return asyncio.run(send())
            ctx.request = request
            def expect(method, path, status=200, **kwargs):
                response = request(method, path, **kwargs)
                assert response.status_code == status, (path, response.status_code, response.text)
                return response.json() if response.content else None
            ctx.expect = expect
            category = expect("POST", "/categories", 201, json={"name": f"Course Notes {suffix}"})
            subject = expect("POST", "/subjects", 201, json={"name": f"Subject {suffix}", "code": f"C{suffix}"})
            ctx.category, ctx.subject = category["id"], subject["id"]
            ctx.term_input = {"name": f"Term {suffix}", "code": f"T{suffix}", "start_date": "2026-09-01", "end_date": "2026-12-31"}
            ctx.term = expect("POST", "/academic-terms", 201, json=ctx.term_input)["id"]
            ctx.course_input = {"subject_id": ctx.subject, "academic_term_id": ctx.term, "code": "CS101",
                                "section": suffix, "title": "Course A", "enrollment_mode": "approval_required"}
            ctx.course = expect("POST", "/courses", 201, json=ctx.course_input)
            ctx.course = expect("POST", f"/courses/{ctx.course['id']}/instructors", json={"user_id": ctx.users['teacher'].id})
            ctx.other = expect("POST", "/courses", 201, actor="other_teacher",
                               json={**ctx.course_input, "section": "B" + suffix, "title": "Course B"})
            ctx.id = ctx.course["id"]
            expect("POST", f"/courses/{ctx.id}/students", 201, actor="teacher",
                   json={"email": ctx.users["student"].email})
            def resource(*, actor="teacher", course_ids=None, visibility="course", approve=True):
                payload = {"title": "Course-private notes", "category_id": ctx.category, "subject_id": ctx.subject,
                           "visibility": visibility, "course_ids": (course_ids or [ctx.id]) if visibility == "course" else []}
                item = expect("POST", "/resources", 201, actor=actor, json=payload)
                file = expect("POST", f"/resources/{item['id']}/files", 201, actor=actor,
                              files={"file": ("notes.pdf", PDF, "application/pdf")})
                if approve:
                    expect("POST", f"/resources/{item['id']}/review", json={"decision": "approved"})
                return item["id"], file["id"]
            ctx.resource = resource
            try:
                yield ctx
            finally:
                app.dependency_overrides.clear()
        transaction.rollback()
    engine.dispose()


def test_complete_course_learning_lifecycle(course_context):
    c = course_context
    # Pending request cannot open the hub, then instructor approval grants access.
    joined = c.expect("POST", "/courses/join", actor="second", json={"join_code": c.course["join_code"].lower()})
    assert joined["status"] == "pending"
    c.expect("GET", f"/courses/{c.id}", 404, actor="second")
    pending = c.expect("GET", "/courses", actor="second")["items"][0]
    assert pending["enrollment_status"] == "pending" and pending["join_code"] is None
    c.expect("PATCH", f"/courses/{c.id}/students/{c.users['second'].id}", actor="teacher", json={"status": "active"})
    resource_id, file_id = c.resource()
    root = f"/resources/{resource_id}"
    assert c.expect("GET", "/resources", actor="student", params={"course_id": c.id})["total"] == 1
    assert c.expect("GET", "/resources", actor=None)["total"] == 0
    c.expect("POST", root + "/views", actor="student")
    c.expect("POST", root + "/views", actor="student")
    view = c.db.scalar(select(ResourceViewHistory).where(ResourceViewHistory.resource_id == resource_id))
    view.viewed_at -= timedelta(minutes=2)
    c.db.commit()
    c.expect("POST", root + "/views", actor="student")
    c.expect("POST", f"/saved-resources/{resource_id}", 201, actor="student")
    preview = c.request("GET", root + f"/files/{file_id}/preview", actor="student")
    assert preview.status_code == 200 and preview.content == PDF and "inline" in preview.headers["content-disposition"]
    assert c.db.scalar(select(func.count(DownloadHistory.id))) == 0
    for _ in range(2):
        assert c.request("GET", root + f"/files/{file_id}/download", actor="student").content == PDF
    question = c.expect("POST", root + "/questions", 201, actor="student",
                        json={"course_id": c.id, "title": "Why third normal form?", "body": "Please explain the dependency."})["id"]
    c.expect("POST", f"/questions/{question}/replies", 201, actor="teacher", json={"body": "Check the transitive dependency."})
    c.expect("PATCH", f"/questions/{question}", 204, actor="teacher", json={"status": "resolved"})
    c.expect("POST", f"/courses/{c.id}/announcements", 201, actor="teacher",
             json={"title": "Next reading", "body": "Please review these notes.", "is_pinned": True})
    notifications = c.expect("GET", "/notifications", actor="student")
    assert {"enrollment_active", "resource_approved", "reply", "resolved", "announcement"} <= {row["type"] for row in notifications["items"]}
    assert "storage_path" not in str(notifications) and c.course["join_code"] not in str(notifications)
    metrics = c.expect("GET", f"/courses/{c.id}/analytics", actor="teacher")
    assert metrics["active_students"] == 2
    assert metrics["total_views"] == 2 and metrics["unique_student_viewers"] == 1
    assert metrics["total_downloads"] == 2 and metrics["unique_student_downloaders"] == 1
    resource_metrics = c.expect("GET", f"/courses/{c.id}/analytics/resources", actor="teacher")["items"][0]
    assert resource_metrics["not_viewed"] == 1 and resource_metrics["not_downloaded"] == 1
    unseen = c.expect("GET", f"/courses/{c.id}/resources/{resource_id}/engagement",
                      actor="teacher", params={"status": "not_viewed", "size": 1})
    assert unseen["total"] == 1 and unseen["items"][0]["user_id"] == c.users["second"].id
    c.expect("PATCH", f"/courses/{c.id}/students/{c.users['student'].id}", actor="teacher", json={"status": "removed"})
    for path in (root, root + "/files", root + f"/files/{file_id}/preview", root + f"/files/{file_id}/download",
                 root + f"/questions?course_id={c.id}", f"/questions/{question}/replies", f"/courses/{c.id}/announcements"):
        c.expect("GET", path, 404, actor="student")
    assert c.expect("GET", "/saved-resources", actor="student")["total"] == 0
    assert c.expect("GET", "/saved-resources/status", actor="student", params={"resource_ids": str(resource_id)})["resource_ids"] == []
    histories = c.expect("GET", "/download-history", actor="student")["items"]
    assert len(histories) == 2 and all(row["resource"] is None and not row["available"] for row in histories)
    assert histories[0]["snapshot"]["resource_title"] == "Course-private notes"
    views = c.expect("GET", "/view-history", actor="student")
    assert views["total"] == 2 and all(row["resource"] is None for row in views["items"])
    assert c.expect("GET", "/view-history", actor="student", params={"search": "Course-private"})["total"] == 0
    assert all(not row["available"] for row in c.expect("GET", "/notifications", actor="student")["items"])
    assert c.db.get(ResourceQuestion, question) is not None
    c.expect("POST", f"/courses/{c.id}/students", 201, actor="teacher", json={"email": c.users["student"].email})
    assert c.expect("GET", "/saved-resources", actor="student")["total"] == 1
    assert c.expect("GET", "/download-history", actor="student")["items"][0]["available"]


@pytest.mark.parametrize("actor", [None, "outsider", "other_teacher"])
@pytest.mark.parametrize("operation", ["detail", "files", "preview", "download", "save", "view", "questions", "ask"])
def test_course_resource_negative_access(course_context, actor, operation):
    c = course_context
    rid, fid = c.resource()
    method, path, body = {
        "detail": ("GET", f"/resources/{rid}", None),
        "files": ("GET", f"/resources/{rid}/files", None),
        "preview": ("GET", f"/resources/{rid}/files/{fid}/preview", None),
        "download": ("GET", f"/resources/{rid}/files/{fid}/download", None),
        "save": ("POST", f"/saved-resources/{rid}", None),
        "view": ("POST", f"/resources/{rid}/views", None),
        "questions": ("GET", f"/resources/{rid}/questions?course_id={c.id}", None),
        "ask": ("POST", f"/resources/{rid}/questions", {"course_id": c.id, "title": "Private?", "body": "Must not be accepted"}),
    }[operation]
    expected = 401 if actor is None and operation not in {"detail", "files"} else 404
    assert c.request(method, path, actor=actor, json=body).status_code == expected
    assert c.expect("GET", "/resources", actor=actor, params={"search": "Course-private"})["total"] == 0


@pytest.mark.parametrize("actor", [None, "student", "outsider", "other_teacher"])
@pytest.mark.parametrize("suffix", ["students", "analytics", "analytics/resources"])
def test_roster_and_analytics_manager_only(course_context, actor, suffix):
    c = course_context
    c.expect("GET", f"/courses/{c.id}/{suffix}", 401 if actor is None else 404, actor=actor)


@pytest.mark.parametrize("actor", ["student", "teacher", "other_teacher"])
def test_terms_are_admin_managed(course_context, actor):
    c = course_context
    c.expect("POST", "/academic-terms", 403, actor=actor, json={**c.term_input, "code": "NEW"})
    c.expect("PUT", f"/academic-terms/{c.term}", 403, actor=actor, json=c.term_input)


def test_multi_course_resource_discussions_and_instructors(course_context):
    c = course_context
    c.expect("POST", f"/courses/{c.id}/instructors", json={"user_id": c.users["other_teacher"].id})
    assert len(c.expect("GET", f"/courses/{c.id}")["instructors"]) == 2
    c.expect("POST", f"/courses/{c.other['id']}/students", 201, actor="other_teacher", json={"email": c.users["outsider"].email})
    rid, _ = c.resource(actor="admin", course_ids=[c.id, c.other["id"]])
    c.expect("GET", f"/resources/{rid}", actor="outsider")
    c.expect("POST", f"/courses/{c.other['id']}/students", 201, actor="other_teacher", json={"email": c.users["student"].email})
    assert c.expect("GET", "/resources", actor="student")["total"] == 1
    question = c.expect("POST", f"/resources/{rid}/questions", 201, actor="student",
                        json={"course_id": c.id, "title": "Class A question", "body": "For class A only"})["id"]
    c.expect("GET", f"/questions/{question}/replies", 404, actor="outsider")
    assert c.expect("GET", f"/resources/{rid}/questions", actor="outsider", params={"course_id": c.other["id"]})["total"] == 0
    c.expect("PATCH", f"/questions/{question}", 204, actor="teacher", json={"is_hidden": True})
    assert c.expect("GET", f"/resources/{rid}/questions", actor="student", params={"course_id": c.id})["items"][0]["body"] == "This post was removed."


@pytest.mark.parametrize("mode,expected,status", [("open_with_code", 200, "active"), ("approval_required", 200, "pending"), ("closed", 404, None)])
def test_enrollment_modes_and_rotation(course_context, mode, expected, status):
    c = course_context
    c.expect("PATCH", f"/courses/{c.id}", actor="teacher", json={"enrollment_mode": mode})
    code = c.expect("POST", f"/courses/{c.id}/join-code", actor="teacher")["join_code"]
    c.expect("POST", "/courses/join", 404, actor="outsider", json={"join_code": c.course["join_code"]})
    response = c.expect("POST", "/courses/join", expected, actor="outsider", json={"join_code": code})
    if status:
        assert response["status"] == status
        c.expect("POST", "/courses/join", 409, actor="outsider", json={"join_code": code})


def test_schedule_overrides_and_archival(course_context):
    c = course_context
    payload = {"day_of_week": 0, "start_time": "08:00", "end_time": "10:00", "location": "A203",
               "effective_start_date": "2026-09-01", "effective_end_date": "2026-12-31"}
    rule = c.expect("POST", f"/courses/{c.id}/schedules", 201, actor="teacher", json=payload)
    for actor in ("student", "other_teacher", "outsider"):
        c.expect("POST", f"/courses/{c.id}/schedules", 404, actor=actor, json=payload)
    c.expect("POST", f"/courses/{c.id}/schedules", 422, actor="teacher", json={**payload, "end_time": "07:00"})
    path = f"/courses/{c.id}/schedules/{rule['id']}/override"
    c.expect("PUT", path, actor="teacher", json={"date": "2026-09-14", "status": "cancelled"})
    c.expect("PUT", path, actor="teacher", json={"date": "2026-09-21", "status": "changed",
                                              "replacement_start_time": "09:00", "replacement_end_time": "11:00",
                                              "replacement_location": "B105"})
    sessions = c.expect("GET", f"/courses/{c.id}/schedule", actor="student", params={"start_date": "2026-09-14", "days": 14})
    assert sessions[0]["status"] == "cancelled" and sessions[1]["location"] == "B105"
    assert sessions[1]["starts_at"].endswith("+07:00")
    assert c.expect("GET", "/courses/upcoming", actor="outsider", params={"start_date": "2026-09-14"}) == []
    rid, _ = c.resource()
    c.expect("PATCH", f"/courses/{c.id}", json={"status": "archived"})
    c.expect("GET", f"/resources/{rid}", actor="student")
    c.expect("POST", f"/courses/{c.id}/schedules", 409, actor="teacher", json=payload)
    c.expect("POST", f"/courses/{c.id}/students", 409, actor="teacher", json={"email": c.users["second"].email})
    c.expect("POST", f"/courses/{c.id}/announcements", 409, actor="teacher", json={"title": "No writes", "body": "Archived"})
    c.expect("PATCH", f"/resources/{rid}", 409, actor="teacher", json={"title": "Archived change"})
    c.expect("PATCH", f"/courses/{c.id}", json={"status": "active"})
    c.expect("GET", f"/courses/{c.id}", actor="student")


def test_account_role_changes_respect_course_relationships(course_context):
    c = course_context
    for name, role in (("teacher", "student"), ("student", "lecturer")):
        c.expect("PATCH", f"/admin/users/{c.users[name].id}", 409, json={"role": role})
    c.expect("PATCH", f"/courses/{c.id}/students/{c.users['student'].id}", actor="teacher", json={"status": "removed"})
    c.expect("PATCH", f"/admin/users/{c.users['student'].id}", json={"role": "lecturer"})


def test_notifications_are_self_scoped_and_readable_once(course_context):
    c = course_context
    notice = c.expect("GET", "/notifications", actor="student")["items"][0]
    c.expect("PATCH", f"/notifications/{notice['id']}/read", 404, actor="outsider")
    assert c.expect("GET", "/notifications/unread-count", actor="student")["count"] == 1
    c.expect("PATCH", f"/notifications/{notice['id']}/read", 204, actor="student")
    c.expect("PATCH", f"/notifications/{notice['id']}/read", 204, actor="student")
    assert c.expect("GET", "/notifications/unread-count", actor="student")["count"] == 0
    c.expect("POST", "/notifications/read-all", 204, actor="student")


def test_term_validation_uniqueness_and_course_creation(course_context):
    c = course_context
    c.expect("POST", "/academic-terms", 422, json={**c.term_input, "end_date": "2026-08-01"})
    c.expect("POST", "/academic-terms", 409, json=c.term_input)
    c.expect("POST", "/courses", 403, actor="student", json=c.course_input)
    c.expect("POST", "/courses", 409, json=c.course_input)
    created = c.expect("POST", "/courses", 201, json={**c.course_input, "section": "ADMIN"})
    assert created["instructors"] == []
    c.expect("POST", f"/courses/{created['id']}/instructors", json={"user_id": c.users["teacher"].id})
    assert c.expect("GET", f"/courses/{created['id']}", actor="teacher")["can_manage"]
    c.expect("PUT", f"/academic-terms/{c.term}", json={**c.term_input, "is_active": False})
    assert not c.expect("GET", f"/courses/{c.id}", actor="teacher")["term"]["is_active"]
    c.expect("PUT", f"/academic-terms/{c.term}", 409, json={**c.term_input, "start_date": "2026-08-01"})


@pytest.mark.parametrize("actor", ["student", "outsider", "other_teacher"])
@pytest.mark.parametrize("operation", ["edit", "rotate", "add", "remove"])
def test_course_management_idor(course_context, actor, operation):
    c = course_context
    method, suffix, payload = {
        "edit": ("PATCH", "", {"description": "Unauthorized update"}),
        "rotate": ("POST", "/join-code", None),
        "add": ("POST", "/students", {"email": c.users["second"].email}),
        "remove": ("PATCH", f"/students/{c.users['student'].id}", {"status": "removed"}),
    }[operation]
    c.expect(method, f"/courses/{c.id}" + suffix, 404, actor=actor, json=payload)


@pytest.mark.parametrize("actor", ["teacher", "other_teacher", "student"])
def test_instructor_assignment_admin_only(course_context, actor):
    c = course_context
    c.expect("POST", f"/courses/{c.id}/instructors", 403, actor=actor, json={"user_id": c.users["other_teacher"].id})
    c.expect("DELETE", f"/courses/{c.id}/instructors/{c.users['teacher'].id}", 403, actor=actor)


def test_direct_enrollment_account_validation_and_pending_rejection(course_context):
    c = course_context
    for email in (c.users['teacher'].email, "unknown@example.edu"):
        c.expect("POST", f"/courses/{c.id}/students", 409, actor="teacher", json={"email": email})
    c.expect("POST", f"/courses/{c.id}/students", 409, actor="teacher", json={"email": c.users['student'].email})
    c.expect("POST", "/courses/join", actor="second", json={"join_code": c.course['join_code']})
    c.expect("PATCH", f"/courses/{c.id}/students/{c.users['second'].id}", actor="teacher", json={"status": "removed"})
    notices = c.expect("GET", "/notifications", actor="second")['items']
    assert notices[0]['type'] == 'enrollment_removed' and not notices[0]['available']
    c.expect("POST", f"/courses/{c.id}/students", 201, actor="teacher", json={"email": c.users['second'].email})
    assert c.db.scalar(select(func.count(CourseEnrollment.id)).where(CourseEnrollment.user_id == c.users['second'].id)) == 1
    c.expect("POST", f"/courses/{c.id}/instructors", 409, json={"user_id": c.users['student'].id})


@pytest.mark.parametrize("status", ["pending", "rejected", "archived"])
def test_membership_cannot_discover_unapproved_resource_associations(course_context, status):
    c = course_context
    rid, fid = c.resource(approve=False)
    if status == "rejected":
        c.expect("POST", f"/resources/{rid}/review", json={"decision": "rejected", "reason": "Needs more explanation"})
    elif status == "archived":
        c.expect("DELETE", f"/resources/{rid}", 204, actor="teacher")
    assert c.expect("GET", "/courses", actor="student", params={"resource_id": rid})['total'] == 0
    c.expect("GET", f"/resources/{rid}", 404, actor="student")
    c.expect("GET", f"/resources/{rid}/files/{fid}/preview", 404, actor="student")
    assert c.expect("GET", "/resources", actor="student")['total'] == 0


def test_resource_audience_validation_and_immutable_rereview(course_context):
    from app.models.resource_review import ResourceReview
    c = course_context
    payload = {"title": "Audience test", "category_id": c.category, "subject_id": c.subject, "visibility": "course"}
    c.expect("POST", "/resources", 422, actor="teacher", json={**payload, "course_ids": []})
    c.expect("POST", "/resources", 403, actor="teacher", json={**payload, "course_ids": [c.other['id']]})
    c.expect("POST", "/resources", 409, actor="teacher", json={**payload, "course_ids": [999999999]})
    rid, _ = c.resource()
    audit = c.db.scalar(select(ResourceReview).where(ResourceReview.resource_id == rid))
    original = (audit.id, audit.decision, audit.reason, audit.created_at)
    updated = c.expect("PATCH", f"/resources/{rid}", actor="teacher", json={"visibility": "public", "course_ids": []})
    assert updated['status'] == 'pending'
    assert c.expect("GET", "/resources", actor=None)['total'] == 0
    c.expect("POST", f"/resources/{rid}/review", json={"decision": "approved"})
    assert c.expect("GET", f"/resources/{rid}", actor=None)['visibility'] == 'public'
    updated = c.expect("PATCH", f"/resources/{rid}", actor="teacher", json={"visibility": "course", "course_ids": [c.id]})
    assert updated['status'] == 'pending'
    c.db.refresh(audit)
    assert (audit.id, audit.decision, audit.reason, audit.created_at) == original
    assert c.db.scalar(select(func.count(ResourceReview.id)).where(ResourceReview.resource_id == rid)) == 2
    c.expect("POST", f"/resources/{rid}/review", json={"decision": "approved"})
    c.expect("POST", f"/courses/{c.other['id']}/instructors", json={"user_id": c.users['teacher'].id})
    assert c.expect("PATCH", f"/resources/{rid}", actor="teacher", json={"course_ids": [c.id, c.other['id']]})['status'] == 'pending'


@pytest.mark.parametrize("actor,expected", [(None, 401), ("student", 404), ("outsider", 404), ("other_teacher", 404)])
def test_announcement_publishing_is_scoped(course_context, actor, expected):
    c = course_context
    c.expect("POST", f"/courses/{c.id}/announcements", expected, actor=actor, json={"title": "Notice", "body": "Only instructors publish"})


def test_announcement_feeds_pinning_and_safe_archive(course_context):
    c = course_context
    root = f"/courses/{c.id}/announcements"
    first = c.expect("POST", root, 201, actor="teacher", json={"title": "Pinned notice", "body": "Important", "is_pinned": True})
    c.expect("POST", root, 201, actor="teacher", json={"title": "New notice", "body": "Reading update"})
    assert c.expect("GET", root, actor="student")['items'][0]['id'] == first['id']
    assert c.expect("GET", "/courses/announcements", actor="outsider")['total'] == 0
    assert c.expect("GET", "/courses/announcements", actor="student")['total'] == 2
    c.expect("PUT", root + f"/{first['id']}", json={"title": "Admin correction", "body": "Updated content"})
    c.expect("DELETE", root + f"/{first['id']}", 204)
    assert c.expect("GET", root, actor="student")['total'] == 1


def test_question_author_permissions_attention_and_reply_history(course_context):
    c = course_context
    rid, _ = c.resource()
    question = c.expect("POST", f"/resources/{rid}/questions", 201, actor="student", json={"course_id": c.id, "title": "Explain joins", "body": "What about outer joins?"})['id']
    assert c.expect("GET", "/courses/attention", actor="teacher", params={"unanswered": True})['total'] == 1
    assert c.expect("GET", "/courses/attention", actor="other_teacher")['total'] == 0
    c.expect("GET", "/courses/attention", 403, actor="student")
    c.expect("PUT", f"/questions/{question}", 204, actor="student", json={"title": "Explain left joins", "body": "Which null values appear?"})
    c.expect("PATCH", f"/questions/{question}", 403, actor="student", json={"status": "resolved"})
    c.expect("PUT", f"/questions/{question}", 403, actor="teacher", json={"title": "Not my post", "body": "Not permitted"})
    reply = c.expect("POST", f"/questions/{question}/replies", 201, actor="student", json={"body": "A follow-up question"})['id']
    c.expect("PUT", f"/replies/{reply}", 204, actor="student", json={"body": "Updated follow-up"})
    assert c.expect("GET", "/courses/attention", actor="teacher", params={"unanswered": True})['total'] == 0
    c.expect("DELETE", f"/replies/{reply}", 204)
    assert c.expect("GET", f"/questions/{question}/replies", actor="student")['items'][0]['body'] == 'This post was removed.'
    c.expect("PATCH", f"/questions/{question}", 204, json={"status": "resolved", "is_pinned": True})
    c.expect("PUT", f"/questions/{question}", 403, actor="student", json={"title": "Locked question", "body": "Cannot edit resolved post"})
    assert c.expect("GET", f"/courses/{c.id}/analytics", actor="teacher")['unresolved_question_count'] == 0
    c.expect("PATCH", f"/questions/{question}", 204, actor="teacher", json={"status": "open"})
    assert c.expect("GET", "/courses/summary", actor="teacher")['unresolved_questions'] == 1


def test_public_questions_and_visibility_context_changes(course_context):
    c = course_context
    rid, _ = c.resource(visibility="public")
    question = c.expect("POST", f"/resources/{rid}/questions", 201, actor="outsider", json={"title": "Public question", "body": "Global resource discussion"})['id']
    c.expect("POST", f"/questions/{question}/replies", 201, actor="teacher", json={"body": "Resource owner answer"})
    c.expect("POST", f"/resources/{rid}/questions", 404, actor="student", json={"course_id": c.id, "title": "Invalid context", "body": "Public context must be global"})
    c.expect("PATCH", f"/resources/{rid}", actor="teacher", json={"visibility": "course", "course_ids": [c.id]})
    c.expect("POST", f"/resources/{rid}/review", json={"decision": "approved"})
    c.expect("GET", f"/questions/{question}/replies", 404, actor="student")
    assert c.db.get(ResourceQuestion, question) is not None


def test_course_analytics_excludes_other_cohorts_and_inactive_accounts(course_context):
    c = course_context
    c.expect("POST", f"/courses/{c.other['id']}/students", 201, actor="other_teacher", json={"email": c.users['outsider'].email})
    rid, fid = c.resource(actor="admin", course_ids=[c.id, c.other['id']])
    c.expect("POST", f"/resources/{rid}/views", actor="outsider")
    c.request("GET", f"/resources/{rid}/files/{fid}/download", actor="outsider")
    stats = c.expect("GET", f"/courses/{c.id}/analytics", actor="teacher")
    assert stats['active_students'] == 1 and stats['total_views'] == stats['total_downloads'] == 0
    assert c.expect("GET", f"/courses/{c.other['id']}/analytics", actor="other_teacher")['unique_student_viewers'] == 1
    c.expect("POST", f"/courses/{c.id}/students", 201, actor="teacher", json={"email": c.users['second'].email})
    root = f"/courses/{c.id}/resources/{rid}/engagement"
    assert c.expect("GET", root, actor="teacher", params={"status": "not_viewed", "size": 1})['pages'] == 2
    assert c.expect("GET", root, actor="teacher", params={"search": "Second"})['items'][0]['user_id'] == c.users['second'].id
    for actor in ('student', 'outsider', 'other_teacher'):
        c.expect("GET", root, 404, actor=actor)
    c.expect("PATCH", f"/admin/users/{c.users['second'].id}", json={"is_active": False})
    assert c.expect("GET", f"/courses/{c.id}/analytics")['active_students'] == 1
    c.expect("GET", f"/courses/{c.id}", 401, actor="second")
    c.expect("PATCH", f"/courses/{c.id}", json={"status": "archived"})
    assert c.expect("GET", f"/courses/{c.id}/analytics", actor="teacher")['active_students'] == 1


def test_notification_fanout_deduplicates_multi_course_and_owner_decisions(course_context):
    c = course_context
    c.expect("POST", f"/courses/{c.other['id']}/students", 201, json={"email": c.users['student'].email})
    rid, _ = c.resource(actor="admin", course_ids=[c.id, c.other['id']])
    notices = c.expect("GET", "/notifications", actor="student")['items']
    assert len([row for row in notices if row['type'] == 'resource_approved']) == 1
    assert c.expect("GET", "/notifications", actor="outsider")['total'] == 0
    rid2, _ = c.resource(approve=False)
    c.expect("POST", f"/resources/{rid2}/review", json={"decision": "rejected", "reason": "Needs revision"})
    notices = c.expect("GET", "/notifications", actor="teacher")['items']
    assert any(row['type'] == 'resource_rejected' for row in notices)
    assert all('storage_path' not in str(row) and c.course['join_code'] not in str(row) for row in notices)


def test_today_upcoming_timezone_and_membership_scope(course_context, monkeypatch):
    c = course_context
    import app.services.schedule as schedule_module
    class FixedClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 9, 13, 18, 0, tzinfo=timezone.utc).astimezone(tz)
    monkeypatch.setattr(schedule_module, 'datetime', FixedClock)
    payload = {"day_of_week": 0, "start_time": "08:00", "end_time": "10:00", "location": "A203", "effective_start_date": "2026-09-01", "effective_end_date": "2026-12-31"}
    c.expect("POST", f"/courses/{c.id}/schedules", 201, actor="teacher", json=payload)
    for actor in ('student', 'teacher'):
        rows = c.expect("GET", "/courses/upcoming", actor=actor, params={"days": 1})
        assert len(rows) == 1 and rows[0]['date'] == '2026-09-14'
    assert c.expect("GET", "/courses/upcoming", actor="other_teacher", params={"days": 1}) == []
    c.expect("GET", f"/courses/{c.id}/schedule", 404, actor="outsider")


def test_admin_can_remove_preserved_instructor_assignment_after_deactivation(course_context):
    c = course_context
    teacher = c.users["teacher"]
    teacher.is_active = False
    c.db.commit()
    admin_view = c.expect("GET", f"/courses/{c.id}")
    assert admin_view["instructors"] == [{"id": teacher.id, "full_name": teacher.full_name, "is_active": False}]
    assert c.expect("GET", f"/courses/{c.id}", actor="student")["instructors"] == []
    c.expect("GET", f"/courses/{c.id}", 401, actor="teacher")
    updated = c.expect("DELETE", f"/courses/{c.id}/instructors/{teacher.id}")
    assert updated["instructors"] == []
    from app.models.course import CourseInstructor
    assignment = c.db.scalar(select(CourseInstructor).where(
        CourseInstructor.course_id == c.id, CourseInstructor.user_id == teacher.id))
    assert assignment is not None and not assignment.is_active
