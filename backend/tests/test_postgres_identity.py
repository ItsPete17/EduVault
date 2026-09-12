"""Real PostgreSQL identity persistence and mocked Google lifecycle integration."""
import asyncio
from datetime import timedelta
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, func, event
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.enums import UserRole
from app.core.identity_security import utcnow, token_digest
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.user import User
from app.models.identity import ExternalIdentity, LecturerAccessRequest, UserSession, RefreshCredential, OAuthAttempt
from app.models.teaching import Notification
from app.repositories.identity import IdentityRepository
from app.services.google_identity import get_google_provider, GoogleIdentityService, OAUTH_COOKIE
from app.services.sessions import SessionService, REFRESH_COOKIE
from app.schemas.identity import GoogleStart
from tests.identity_helpers import authenticated_token
from tests.test_postgres_courses import course_context as course_context

pytestmark = [pytest.mark.postgres, pytest.mark.skipif(not settings.test_database_url, reason="Dedicated PostgreSQL test database required")]
PASSWORD = "Identity Test Passphrase"
PASSWORD_HASH = hash_password(PASSWORD)
ORIGIN = {"Origin": "http://127.0.0.1:5173"}


@pytest.fixture
def identity_context(monkeypatch, captured_mail):
    target, development = make_url(settings.test_database_url), make_url(settings.database_url)
    identify = lambda url: (url.host, url.port or 5432, url.database)
    assert target.get_backend_name() == "postgresql" and "test" in target.database.lower()
    assert identify(target) != identify(development)
    engine = create_engine(target)
    with engine.connect() as connection:
        transaction = connection.begin()
        Base.metadata.create_all(connection)
        with Session(connection, expire_on_commit=False, join_transaction_mode="create_savepoint") as db:
            app.dependency_overrides[get_db] = lambda: db
            suffix = uuid4().hex[:12]
            ctx = SimpleNamespace(db=db, users={}, headers={}, mail=captured_mail)
            for name, role in (("student", UserRole.STUDENT), ("other", UserRole.STUDENT),
                               ("lecturer", UserRole.LECTURER), ("admin", UserRole.ADMIN)):
                user = User(full_name=name.title(), email=f"{name}-{suffix}@example.edu",
                            hashed_password=PASSWORD_HASH, role=role, is_active=True, email_verified_at=utcnow())
                db.add(user); db.flush(); ctx.users[name] = user
            db.commit()
            ctx.repo = IdentityRepository(db)
            class Provider:
                profile = {"subject": "google-" + suffix, "email": "google-" + suffix + "@example.edu", "name": "Google Student"}
                async def authorization_url(self, state, nonce, verifier):
                    self.state, self.nonce, self.verifier = state, nonce, verifier
                    return "https://accounts.google.com/o/oauth2/v2/auth?state=" + state
                async def exchange(self, code, nonce, verifier):
                    assert nonce == self.nonce and verifier == self.verifier
                    return dict(self.profile)
            ctx.provider = Provider()
            app.dependency_overrides[get_google_provider] = lambda: ctx.provider
            monkeypatch.setattr(settings, "google_client_id", "test-client")
            monkeypatch.setattr(settings, "google_client_secret", "test-secret")
            with TestClient(app, raise_server_exceptions=True) as client:
                ctx.client = client
                def request(method, path, actor=None, **kwargs):
                    headers = dict(ORIGIN)
                    if actor:
                        if actor not in ctx.headers: ctx.headers[actor] = {"Authorization": "Bearer " + authenticated_token(ctx.users[actor])}
                        headers.update(ctx.headers[actor])
                    headers.update(kwargs.pop("headers", {}))
                    return client.request(method, "/api/v1" + path, headers=headers, **kwargs)
                ctx.request = request
                def google(actor=None):
                    payload = {"purpose": "link", "current_password": PASSWORD} if actor else {}
                    result = request("POST", "/auth/google/start", actor, json=payload)
                    assert result.status_code == 200, result.text
                    return request("GET", "/auth/google/callback", params={"state": ctx.provider.state, "code": "test-code"}, follow_redirects=False)
                ctx.google = google
                try: yield ctx
                finally: app.dependency_overrides.clear()
        transaction.rollback()
    engine.dispose()


def submit(c, actor="student"):
    result = c.request("POST", "/account/lecturer-requests", actor, json={"reason": "I teach university computer science."})
    assert result.status_code == 201, result.text
    return result.json()


def test_lecturer_request_approval_history_notification_and_current_role(identity_context):
    c = identity_context
    row = submit(c)
    stale = c.headers["student"].copy()
    result = c.request("POST", f"/admin/lecturer-requests/{row['id']}/review", "admin", json={"decision": "approved"})
    assert result.status_code == 200 and result.json()["status"] == "approved"
    assert c.users["student"].role == UserRole.LECTURER
    assert c.request("GET", "/auth/me", headers=stale).json()["role"] == "lecturer"
    assert c.db.scalar(select(func.count(Notification.id)).where(Notification.user_id == c.users["student"].id, Notification.type == "lecturer_request_approved")) == 1
    assert c.request("GET", "/account/lecturer-requests", "student").json()["total"] == 1
    assert c.request("POST", f"/admin/lecturer-requests/{row['id']}/review", "admin", json={"decision": "rejected", "reason": "Changed decision"}).status_code == 409
    from app.models.course import CourseInstructor
    assert c.db.scalar(select(func.count(CourseInstructor.id)).where(CourseInstructor.user_id == c.users["student"].id)) == 0


def test_lecturer_rejection_requires_reason_retains_student_and_notifies(identity_context):
    c = identity_context; row = submit(c)
    path = f"/admin/lecturer-requests/{row['id']}/review"
    assert c.request("POST", path, "admin", json={"decision": "rejected"}).status_code == 422
    result = c.request("POST", path, "admin", json={"decision": "rejected", "reason": "Please contact your department."})
    assert result.status_code == 200 and result.json()["review_reason"] == "Please contact your department."
    assert c.users["student"].role == UserRole.STUDENT
    assert c.db.scalar(select(func.count(Notification.id)).where(Notification.user_id == c.users["student"].id, Notification.type == "lecturer_request_rejected")) == 1
    assert submit(c)["id"] != row["id"]


def test_lecturer_duplicate_pending_uniqueness_and_cancel(identity_context):
    c = identity_context; row = submit(c)
    assert c.request("POST", "/account/lecturer-requests", "student", json={"reason": "Another meaningful application reason."}).status_code == 409
    with pytest.raises(IntegrityError):
        with c.db.begin_nested():
            c.db.add(LecturerAccessRequest(user_id=c.users["student"].id, reason="Database uniqueness test", status="pending"))
            c.db.flush()
    assert c.request("POST", f"/account/lecturer-requests/{row['id']}/cancel", "other").status_code == 404
    assert c.request("POST", f"/account/lecturer-requests/{row['id']}/cancel", "student").status_code == 204
    assert c.request("POST", f"/account/lecturer-requests/{row['id']}/cancel", "student").status_code == 409
    assert c.request("GET", "/account/lecturer-requests", "other").json()["items"] == []
    assert submit(c)["id"] != row["id"]


@pytest.mark.parametrize("actor", [None, "student", "lecturer"])
def test_lecturer_review_admin_only(identity_context, actor):
    c = identity_context; row = submit(c)
    result = c.request("POST", f"/admin/lecturer-requests/{row['id']}/review", actor, json={"decision": "approved"})
    assert result.status_code == (401 if actor is None else 403)


@pytest.mark.parametrize("actor", ["lecturer", "admin"])
def test_redundant_lecturer_request_forbidden(identity_context, actor):
    assert identity_context.request("POST", "/account/lecturer-requests", actor, json={"reason": "I already have a privileged role."}).status_code == 403


def test_admin_lecturer_list_pagination_has_bounded_queries(identity_context):
    c = identity_context; submit(c); submit(c, "other")
    c.headers["admin"] = {"Authorization": "Bearer " + authenticated_token(c.users["admin"])}
    statements = []
    def count(*args): statements.append(args[2])
    event.listen(c.db.bind, "before_cursor_execute", count)
    try: response = c.request("GET", "/admin/lecturer-requests?size=1&page=2&status=pending", "admin")
    finally: event.remove(c.db.bind, "before_cursor_execute", count)
    assert response.status_code == 200 and response.json()["total"] == 2
    assert len(response.json()["items"]) == 1 and len(statements) <= 6


@pytest.mark.parametrize("fault", ["wrong_state", "missing_cookie", "expired", "replay"])
def test_google_state_boundaries(identity_context, fault):
    c = identity_context
    assert c.request("POST", "/auth/google/start", json={}).status_code == 200
    state = c.provider.state
    if fault == "wrong_state": state = "attacker-state"
    if fault == "missing_cookie": c.client.cookies.clear()
    if fault == "expired":
        record = c.repo.attempt(token_digest(state, "oauth_state")); record.expires_at = utcnow() - timedelta(seconds=1); c.repo.save(record)
    if fault == "replay":
        cookie = c.client.cookies.get(OAUTH_COOKIE)
        first = c.request("GET", "/auth/google/callback", params={"state": state, "code": "code"}, follow_redirects=False)
        assert "signed_in" in first.headers["location"]
        c.client.cookies.set(OAUTH_COOKIE, cookie, path="/api/v1/auth/google")
    result = c.request("GET", "/auth/google/callback", params={"state": state, "code": "code"}, follow_redirects=False)
    assert result.status_code == 303 and result.headers["location"].endswith("result=failed")


def test_google_new_identity_is_verified_student_and_uses_normal_session(identity_context):
    c = identity_context
    c.provider.profile.update(role="admin", is_admin=True)
    response = c.google()
    assert response.status_code == 303 and response.headers["location"].endswith("result=signed_in")
    user = c.repo.user_by_email(c.provider.profile["email"])
    assert user.role == UserRole.STUDENT and user.email_verified_at and user.hashed_password is None
    assert c.repo.identity(subject=c.provider.profile["subject"]).user_id == user.id
    refreshed = c.request("POST", "/auth/refresh")
    assert refreshed.status_code == 200
    profile = c.request("GET", "/account", headers={"Authorization": "Bearer " + refreshed.json()["access_token"]})
    assert profile.json()["google_connected"] and not profile.json()["has_password"]
    assert c.request("POST", "/account/google/disconnect", headers={"Authorization": "Bearer " + refreshed.json()["access_token"]}, json={}).status_code == 409


@pytest.mark.parametrize("actor", ["student", "lecturer", "admin"])
def test_google_email_collision_never_links_or_elevates(identity_context, actor):
    c = identity_context; user = c.users[actor]
    c.provider.profile["email"] = user.email
    before = user.role
    response = c.google()
    assert response.headers["location"].endswith("result=existing_account")
    assert c.repo.identity(user_id=user.id) is None and user.role == before


def test_authenticated_google_link_login_and_unlink(identity_context):
    c = identity_context
    response = c.google("student")
    assert response.headers["location"].endswith("result=connected")
    assert c.repo.identity(user_id=c.users["student"].id)
    # Stable subject still authenticates if the provider's email changes.
    c.provider.profile["email"] = "changed-google@example.edu"
    assert c.google().headers["location"].endswith("result=signed_in")
    assert c.request("POST", "/account/google/disconnect", "student", json={"current_password": "wrong"}).status_code == 400
    assert c.request("POST", "/account/google/disconnect", "student", json={"current_password": PASSWORD}).status_code == 204
    assert c.repo.identity(user_id=c.users["student"].id) is None
    assert c.users["student"].email != "changed-google@example.edu"


def test_google_link_revoked_initiating_session_cannot_complete(identity_context):
    c = identity_context
    assert c.request("POST", "/auth/google/start", "student", json={"purpose": "link", "current_password": PASSWORD}).status_code == 200
    c.repo.revoke_sessions(c.users["student"].id); c.repo.save()
    response = c.request("GET", "/auth/google/callback", params={"state": c.provider.state, "code": "code"}, follow_redirects=False)
    assert response.headers["location"].endswith("result=failed")
    assert c.repo.identity(user_id=c.users["student"].id) is None


def test_google_link_session_owner_mismatch_rejected(identity_context):
    c = identity_context
    assert c.request("POST", "/auth/google/start", "student", json={"purpose": "link", "current_password": PASSWORD}).status_code == 200
    attempt = c.repo.attempt(token_digest(c.provider.state, "oauth_state"))
    attempt.user_id = c.users["other"].id; c.repo.save(attempt)
    result = c.request("GET", "/auth/google/callback", params={"state": c.provider.state, "code": "code"}, follow_redirects=False)
    assert result.headers["location"].endswith("result=failed")


def test_google_subject_and_user_provider_unique(identity_context):
    c = identity_context; assert "connected" in c.google("student").headers["location"]
    for user_id, subject in [(c.users["other"].id, c.provider.profile["subject"]),
                             (c.users["student"].id, "different-subject")]:
        with pytest.raises(IntegrityError):
            with c.db.begin_nested():
                c.db.add(ExternalIdentity(user_id=user_id, provider="google", subject=subject)); c.db.flush()


def test_session_cross_user_revoke_and_listing(identity_context):
    c = identity_context
    c.request("GET", "/account", "student"); c.request("GET", "/account", "other")
    sid = c.repo.sessions(c.users["student"].id)[0].id
    response = c.request("GET", "/account/sessions", "other")
    assert all(row["id"] != sid for row in response.json())
    assert c.request("DELETE", "/account/sessions/" + sid, "other").status_code == 404
    assert c.request("GET", "/auth/me", "student").status_code == 200


def test_admin_security_summary_safe_and_revocation_persistent(identity_context):
    c = identity_context; c.request("GET", "/account", "student")
    user = c.users["student"]
    result = c.request("GET", f"/admin/users/{user.id}/security", "admin")
    assert result.json()["email_verified_at"] and result.json()["has_password"]
    assert result.json()["active_session_count"] == 1
    for forbidden in ("hashed_password", PASSWORD_HASH, "token_hash", "subject", "access_token"):
        assert forbidden not in result.text
    assert c.request("POST", f"/admin/users/{user.id}/revoke-sessions", "admin").status_code == 204
    assert c.request("GET", "/auth/me", "student").status_code == 401


@pytest.mark.parametrize("action", ["revoke-sessions", "send-password-reset"])
def test_admin_accounts_read_only_for_security_tools(identity_context, action):
    c = identity_context
    assert c.request("POST", f"/admin/users/{c.users['admin'].id}/{action}", "admin").status_code == 409


@pytest.mark.parametrize("actor", [None, "student", "lecturer"])
def test_admin_security_tools_protected(identity_context, actor):
    c = identity_context
    assert c.request("GET", f"/admin/users/{c.users['other'].id}/security", actor).status_code == (401 if actor is None else 403)


def test_admin_reset_sends_mail_without_exposing_token(identity_context):
    c = identity_context
    result = c.request("POST", f"/admin/users/{c.users['student'].id}/send-password-reset", "admin")
    assert result.status_code == 200 and c.mail.messages
    raw = parse_qs(urlsplit(c.mail.messages[-1]["link"]).fragment)["token"][0]
    assert raw not in result.text and c.repo.token(token_digest(raw, "reset_password"))


def test_deactivation_revokes_sessions_and_reactivation_cannot_restore(identity_context):
    c = identity_context; c.request("GET", "/account", "student")
    user = c.users["student"]
    for active in (False, True):
        assert c.request("PATCH", f"/admin/users/{user.id}", "admin", json={"is_active": active}).status_code == 200
        assert c.request("GET", "/auth/me", "student").status_code == 401
    assert c.request("POST", "/auth/login", data={"username": user.email, "password": PASSWORD}).status_code == 200


def test_admin_auth_summary_query_is_aggregate(identity_context):
    c = identity_context
    c.request("GET", "/account", "student")
    result = c.request("GET", "/admin/users", "admin")
    assert result.status_code == 200
    row = next(row for row in result.json()["items"] if row["id"] == c.users["student"].id)
    assert row["has_password"] and not row["google_connected"] and row["active_session_count"] == 1


def test_postgres_registration_verification_reset_roundtrip(identity_context):
    c = identity_context
    email = "new-" + uuid4().hex + "@example.edu"
    result = c.request("POST", "/auth/register", json={"full_name": "New Student", "email": email, "password": PASSWORD})
    assert result.status_code == 201 and not result.json()["email_verified_at"]
    verify = parse_qs(urlsplit(c.mail.messages[-1]["link"]).fragment)["token"][0]
    assert c.request("POST", "/auth/verify-email", json={"token": verify}).status_code == 200
    signed = c.request("POST", "/auth/login", data={"username": email, "password": PASSWORD})
    assert signed.status_code == 200
    header = {"Authorization": "Bearer " + signed.json()["access_token"]}
    assert c.request("GET", "/account", headers=header).json()["role"] == "student"
    assert c.request("POST", "/auth/forgot-password", json={"email": email}).status_code == 200
    reset = parse_qs(urlsplit(c.mail.messages[-1]["link"]).fragment)["token"][0]
    assert c.request("POST", "/auth/reset-password", json={"token": reset, "new_password": "A replacement passphrase"}).status_code == 200
    assert c.request("GET", "/account", headers=header).status_code == 401
    assert c.request("POST", "/auth/login", data={"username": email, "password": "A replacement passphrase"}).status_code == 200


def test_lecturer_approval_preserves_course_role_safety_and_history(course_context):
    from app.models.course import CourseEnrollment, CourseInstructor
    c = course_context
    row = c.expect("POST", "/account/lecturer-requests", 201, actor="student",
                   json={"reason": "I would like to teach at this university."})
    path = f"/admin/lecturer-requests/{row['id']}/review"
    c.expect("POST", path, 409, json={"decision": "approved"})
    assert c.users["student"].role == UserRole.STUDENT
    c.expect("PATCH", f"/courses/{c.id}/students/{c.users['student'].id}", actor="teacher", json={"status": "removed"})
    c.expect("POST", path, json={"decision": "approved"})
    assert c.users["student"].role == UserRole.LECTURER
    enrollment = c.db.scalar(select(CourseEnrollment).where(CourseEnrollment.user_id == c.users["student"].id))
    assert enrollment.status == "removed"
    assert c.db.scalar(select(func.count(CourseInstructor.id)).where(CourseInstructor.user_id == c.users["student"].id)) == 0


def test_expired_identity_maintenance_is_dry_run_and_preserves_current_state(identity_context):
    from app.scripts.purge_identity_tokens import purge_expired_identity
    c = identity_context
    _, raw, session = SessionService(c.repo).issue(c.users["student"])
    session.expires_at = utcnow() - timedelta(days=8)
    c.repo.save(session)
    c.request("GET", "/account", "other")
    row = submit(c)
    counts = purge_expired_identity(c.db)
    assert counts["user_sessions"] == 1 and c.repo.session(session.id)
    purge_expired_identity(c.db, apply=True)
    assert c.repo.session(session.id) is None
    assert c.repo.credential(token_digest(raw, "refresh")) is None
    assert c.repo.sessions(c.users["other"].id) and c.repo.request(row["id"])
