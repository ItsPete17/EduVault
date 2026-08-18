import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient, Response

from app.api.dependencies import (
    get_catalog_repository,
    get_resource_file_repository,
    get_resource_repository,
    get_review_repository,
    get_storage_service,
    get_user_repository,
)
from app.core.enums import ResourceStatus, UserRole
from app.core.security import create_access_token
from app.main import app
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.user import User
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.services.catalog import CatalogService
from app.services.storage import LocalStorageService
from tests.fakes import (
    InMemoryCatalogRepository,
    InMemoryResourceFileRepository,
    InMemoryResourceRepository,
    InMemoryReviewRepository,
    InMemoryUserRepository,
)


def api_request(method: str, path: str, **kwargs: object) -> Response:
    async def send() -> Response:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


def auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}


def add_user(users: InMemoryUserRepository, role: UserRole) -> User:
    number = users.next_id
    return users.create(
        User(
            full_name=f"{role.value.title()} {number}",
            email=f"{role.value}{number}@example.edu",
            hashed_password="not-used",
            role=role,
            is_active=True,
        )
    )


@dataclass
class ReviewContext:
    users: InMemoryUserRepository
    catalog: InMemoryCatalogRepository
    resources: InMemoryResourceRepository
    files: InMemoryResourceFileRepository
    reviews: InMemoryReviewRepository
    storage: LocalStorageService
    student: User
    lecturer: User
    other_lecturer: User
    admin: User
    other_admin: User
    category_id: int
    other_category_id: int
    subject_id: int
    other_subject_id: int


@pytest.fixture
def context(tmp_path: Path) -> ReviewContext:
    users = InMemoryUserRepository()
    student = add_user(users, UserRole.STUDENT)
    lecturer = add_user(users, UserRole.LECTURER)
    other_lecturer = add_user(users, UserRole.LECTURER)
    admin = add_user(users, UserRole.ADMIN)
    other_admin = add_user(users, UserRole.ADMIN)
    catalog = InMemoryCatalogRepository()
    catalog_service = CatalogService(catalog)
    category = catalog_service.create_category(CategoryCreate(name="Lecture Notes"))
    other_category = catalog_service.create_category(CategoryCreate(name="Lab Materials"))
    subject = catalog_service.create_subject(
        SubjectCreate(name="Database Systems", code="DBS301")
    )
    other_subject = catalog_service.create_subject(
        SubjectCreate(name="Software Engineering", code="SWE401")
    )
    resources = InMemoryResourceRepository(users, catalog)
    files = InMemoryResourceFileRepository(resources)
    reviews = InMemoryReviewRepository(resources)
    storage = LocalStorageService(tmp_path / "private-storage")
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_catalog_repository] = lambda: catalog
    app.dependency_overrides[get_resource_repository] = lambda: resources
    app.dependency_overrides[get_resource_file_repository] = lambda: files
    app.dependency_overrides[get_review_repository] = lambda: reviews
    app.dependency_overrides[get_storage_service] = lambda: storage
    yield ReviewContext(
        users=users,
        catalog=catalog,
        resources=resources,
        files=files,
        reviews=reviews,
        storage=storage,
        student=student,
        lecturer=lecturer,
        other_lecturer=other_lecturer,
        admin=admin,
        other_admin=other_admin,
        category_id=category.id,
        other_category_id=other_category.id,
        subject_id=subject.id,
        other_subject_id=other_subject.id,
    )
    app.dependency_overrides.clear()


def add_resource(
    context: ReviewContext,
    *,
    uploader: User | None = None,
    status: ResourceStatus = ResourceStatus.PENDING,
    title: str = "Database Normalization Guide",
    description: str = "A structured guide to relational normal forms.",
    category_id: int | None = None,
    subject_id: int | None = None,
    with_file: bool = False,
) -> Resource:
    resource = context.resources.create(
        Resource(
            title=title,
            description=description,
            uploader_id=(uploader or context.lecturer).id,
            category_id=category_id or context.category_id,
            subject_id=subject_id or context.subject_id,
            status=status,
            approved_by=context.admin.id if status == ResourceStatus.APPROVED else None,
            approved_at=datetime.now(timezone.utc)
            if status == ResourceStatus.APPROVED
            else None,
            rejection_reason="Please upload the final lecture version."
            if status == ResourceStatus.REJECTED
            else None,
        )
    )
    if with_file:
        add_file(context, resource)
    return resource


def add_file(context: ReviewContext, resource: Resource, name: str = "guide.pdf") -> ResourceFile:
    return context.files.create(
        ResourceFile(
            resource_id=resource.id,
            original_filename=name,
            stored_filename=f"{resource.id}-{context.files.next_id}.pdf",
            storage_path=f"resources/{resource.id}/{resource.id}-{context.files.next_id}.pdf",
            mime_type="application/pdf",
            extension="pdf",
            file_size=128,
        ),
        resource,
    )


def review(
    context: ReviewContext,
    resource: Resource,
    decision: str,
    *,
    reason: str | None = None,
    user: User | None = None,
) -> Response:
    payload: dict[str, str] = {"decision": decision}
    if reason is not None:
        payload["reason"] = reason
    return api_request(
        "POST",
        f"/api/v1/resources/{resource.id}/review",
        json=payload,
        headers=auth(user or context.admin),
    )


def test_student_cannot_review(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    assert review(context, resource, "approved", user=context.student).status_code == 403


def test_lecturer_cannot_review(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    assert review(context, resource, "approved", user=context.lecturer).status_code == 403


def test_admin_can_approve_pending_resource(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    response = review(context, resource, "approved")
    assert response.status_code == 200
    assert response.json()["decision"] == "approved"
    assert resource.status == ResourceStatus.APPROVED


def test_admin_can_reject_pending_resource_without_attachment(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = review(
        context, resource, "rejected", reason="Please upload the final lecture version."
    )
    assert response.status_code == 200
    assert resource.status == ResourceStatus.REJECTED


def test_approval_without_attachment_fails(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = review(context, resource, "approved")
    assert response.status_code == 409
    assert response.json()["detail"] == (
        "This resource must contain at least one attachment before approval."
    )


@pytest.mark.parametrize("reason", [None, "", "   \n\t  "])
def test_rejection_requires_non_whitespace_reason(
    context: ReviewContext, reason: str | None
) -> None:
    resource = add_resource(context)
    response = review(context, resource, "rejected", reason=reason)
    assert response.status_code == 422
    assert response.json()["detail"] == "A rejection reason is required."


def test_rejection_reason_requires_meaningful_length(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = review(context, resource, "rejected", reason="Too short")
    assert response.status_code == 422
    assert "at least 10 characters" in response.json()["detail"]


def test_approval_sets_server_reviewer_time_and_clears_rejection(
    context: ReviewContext,
) -> None:
    resource = add_resource(context, with_file=True)
    resource.rejection_reason = "Old feedback"
    response = review(context, resource, "approved")
    assert response.status_code == 200
    assert resource.approved_by == context.admin.id
    assert resource.approved_at is not None
    assert resource.rejection_reason is None


def test_rejection_clears_approval_metadata_and_stores_trimmed_reason(
    context: ReviewContext,
) -> None:
    resource = add_resource(context)
    resource.approved_by = context.other_admin.id
    resource.approved_at = datetime.now(timezone.utc)
    response = review(
        context,
        resource,
        "rejected",
        reason="  Please   upload the final lecture version.  ",
    )
    assert response.status_code == 200
    assert resource.approved_by is None and resource.approved_at is None
    assert resource.rejection_reason == "Please upload the final lecture version."


@pytest.mark.parametrize(
    ("decision", "reason"),
    [("approved", None), ("rejected", "Please revise the lecture material.")],
)
def test_every_successful_decision_creates_one_history_record(
    context: ReviewContext, decision: str, reason: str | None
) -> None:
    resource = add_resource(context, with_file=decision == "approved")
    response = review(context, resource, decision, reason=reason)
    assert response.status_code == 200
    assert len(context.reviews.list_for_resource(resource.id)) == 1
    assert context.reviews.list_for_resource(resource.id)[0].reviewer_id == context.admin.id


def test_lecturer_can_see_review_history_for_own_resource(context: ReviewContext) -> None:
    resource = add_resource(context)
    review(context, resource, "rejected", reason="Please revise the lecture material.")
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}/reviews", headers=auth(context.lecturer)
    )
    assert response.status_code == 200
    assert response.json()[0]["reviewer"] == {
        "id": context.admin.id,
        "full_name": context.admin.full_name,
    }
    assert "email" not in response.json()[0]["reviewer"]


def test_lecturer_cannot_see_another_lecturers_history(context: ReviewContext) -> None:
    resource = add_resource(context, uploader=context.other_lecturer)
    review(context, resource, "rejected", reason="Please revise the lecture material.")
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}/reviews", headers=auth(context.lecturer)
    )
    assert response.status_code == 404


def test_student_cannot_see_internal_review_history(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}/reviews", headers=auth(context.student)
    )
    assert response.status_code == 403


def test_anonymous_cannot_see_internal_review_history(context: ReviewContext) -> None:
    resource = add_resource(context)
    assert api_request("GET", f"/api/v1/resources/{resource.id}/reviews").status_code == 401


def test_admin_can_see_history_for_any_resource(context: ReviewContext) -> None:
    resource = add_resource(context, uploader=context.other_lecturer)
    review(context, resource, "rejected", reason="Please revise the lecture material.")
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}/reviews", headers=auth(context.admin)
    )
    assert response.status_code == 200 and len(response.json()) == 1


def test_review_history_is_newest_first(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    review(context, resource, "approved")
    api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Updated Normalization Guide"},
        headers=auth(context.lecturer),
    )
    review(context, resource, "rejected", reason="Please revise the updated lecture guide.")
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}/reviews", headers=auth(context.lecturer)
    )
    assert [item["decision"] for item in response.json()] == ["rejected", "approved"]


def test_pending_queue_contains_pending_only_with_attachment_counts(
    context: ReviewContext,
) -> None:
    pending = add_resource(context, with_file=True)
    add_file(context, pending, "exercises.pdf")
    add_resource(context, status=ResourceStatus.APPROVED)
    add_resource(context, status=ResourceStatus.REJECTED)
    add_resource(context, status=ResourceStatus.ARCHIVED)
    response = api_request(
        "GET", "/api/v1/resources/review-queue", headers=auth(context.admin)
    )
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["attachment_count"] == 2


@pytest.mark.parametrize("decision", ["approved", "rejected"])
def test_reviewed_resource_is_removed_from_queue(
    context: ReviewContext, decision: str
) -> None:
    resource = add_resource(context, with_file=decision == "approved")
    reason = "Please revise the submitted lecture guide." if decision == "rejected" else None
    review(context, resource, decision, reason=reason)
    response = api_request(
        "GET", "/api/v1/resources/review-queue", headers=auth(context.admin)
    )
    assert response.json()["total"] == 0


def test_non_admin_cannot_open_review_queue(context: ReviewContext) -> None:
    response = api_request(
        "GET", "/api/v1/resources/review-queue", headers=auth(context.lecturer)
    )
    assert response.status_code == 403


def test_archived_resource_is_not_reviewable(context: ReviewContext) -> None:
    resource = add_resource(context, status=ResourceStatus.ARCHIVED, with_file=True)
    response = review(context, resource, "approved")
    assert response.status_code == 409
    assert response.json()["detail"] == "Archived resources cannot be reviewed."


@pytest.mark.parametrize("status", [ResourceStatus.APPROVED, ResourceStatus.REJECTED])
def test_already_reviewed_resource_cannot_be_reviewed_again(
    context: ReviewContext, status: ResourceStatus
) -> None:
    resource = add_resource(context, status=status, with_file=True)
    response = review(context, resource, "approved")
    assert response.status_code == 409
    assert response.json()["detail"] == "This resource has already been reviewed."


def test_stale_second_review_cannot_overwrite_first_decision(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    first = review(context, resource, "approved", user=context.admin)
    second = review(
        context,
        resource,
        "rejected",
        reason="A stale administrator tries to reject this.",
        user=context.other_admin,
    )
    assert first.status_code == 200 and second.status_code == 409
    assert resource.status == ResourceStatus.APPROVED
    assert len(context.reviews.list_for_resource(resource.id)) == 1


def test_approved_resource_appears_in_public_library(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    review(context, resource, "approved")
    response = api_request("GET", "/api/v1/resources")
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["id"] == resource.id


def test_rejected_resource_never_appears_publicly(context: ReviewContext) -> None:
    resource = add_resource(context)
    review(context, resource, "rejected", reason="Please revise the lecture material.")
    assert api_request("GET", "/api/v1/resources").json()["total"] == 0


def test_approved_edit_returns_pending_disappears_then_reapproval_restores_public(
    context: ReviewContext,
) -> None:
    resource = add_resource(context, with_file=True)
    review(context, resource, "approved")
    edited = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"description": "Materially revised lecture guide."},
        headers=auth(context.lecturer),
    )
    assert edited.status_code == 200 and edited.json()["status"] == "pending"
    assert api_request("GET", "/api/v1/resources").json()["total"] == 0
    assert review(context, resource, "approved").status_code == 200
    assert api_request("GET", "/api/v1/resources").json()["total"] == 1
    assert len(context.reviews.list_for_resource(resource.id)) == 2


def test_rejected_edit_returns_pending_and_preserves_old_history(
    context: ReviewContext,
) -> None:
    resource = add_resource(context)
    review(context, resource, "rejected", reason="Please revise the lecture material.")
    edited = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"description": "Revised with clearer learning outcomes."},
        headers=auth(context.lecturer),
    )
    assert edited.status_code == 200 and edited.json()["status"] == "pending"
    assert edited.json()["rejection_reason"] is None
    assert len(context.reviews.list_for_resource(resource.id)) == 1


def test_attachment_mutation_returns_approved_to_pending_without_deleting_history(
    context: ReviewContext,
) -> None:
    resource = add_resource(context, with_file=True)
    review(context, resource, "approved")
    response = api_request(
        "POST",
        f"/api/v1/resources/{resource.id}/files",
        files={"file": ("updated.pdf", b"%PDF-1.7\nupdated\n%%EOF", "application/pdf")},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 201
    assert resource.status == ResourceStatus.PENDING
    assert len(context.reviews.list_for_resource(resource.id)) == 1
    assert api_request("GET", "/api/v1/resources").json()["total"] == 0


def test_queue_search_category_subject_and_uploader_filters(context: ReviewContext) -> None:
    target = add_resource(
        context,
        uploader=context.other_lecturer,
        title="Network Security Laboratory",
        description="TLS packet inspection.",
        category_id=context.other_category_id,
        subject_id=context.other_subject_id,
    )
    add_resource(context, title="Database Indexing Guide")
    response = api_request(
        "GET",
        "/api/v1/resources/review-queue",
        params={
            "search": "packet",
            "category_id": context.other_category_id,
            "subject_id": context.other_subject_id,
            "uploader_id": context.other_lecturer.id,
        },
        headers=auth(context.admin),
    )
    assert response.status_code == 200 and response.json()["total"] == 1
    assert response.json()["items"][0]["id"] == target.id


def test_queue_pagination(context: ReviewContext) -> None:
    for number in range(5):
        add_resource(context, title=f"Pending Guide {number}")
    response = api_request(
        "GET",
        "/api/v1/resources/review-queue",
        params={"page": 2, "size": 2},
        headers=auth(context.admin),
    )
    assert response.json()["total"] == 5
    assert response.json()["pages"] == 3
    assert len(response.json()["items"]) == 2


@pytest.mark.parametrize(
    ("sort", "expected"),
    [("title_asc", ["Alpha Guide", "Zulu Guide"]), ("title_desc", ["Zulu Guide", "Alpha Guide"])],
)
def test_queue_sorting(
    context: ReviewContext, sort: str, expected: list[str]
) -> None:
    add_resource(context, title="Zulu Guide")
    add_resource(context, title="Alpha Guide")
    response = api_request(
        "GET",
        "/api/v1/resources/review-queue",
        params={"sort": sort},
        headers=auth(context.admin),
    )
    assert [item["title"] for item in response.json()["items"]] == expected


def test_queue_newest_sort_uses_latest_submission_update(context: ReviewContext) -> None:
    older = add_resource(context, title="Older submission")
    newer = add_resource(context, title="Newer submission")
    context.resources.save(older)
    older.updated_at = datetime.now(timezone.utc) + timedelta(hours=1)
    response = api_request(
        "GET", "/api/v1/resources/review-queue", headers=auth(context.admin)
    )
    assert response.json()["items"][0]["id"] == older.id
    assert newer.id != older.id


def test_admin_and_lecturer_stats_are_scoped(context: ReviewContext) -> None:
    add_resource(context, status=ResourceStatus.PENDING)
    add_resource(context, status=ResourceStatus.APPROVED)
    add_resource(context, uploader=context.other_lecturer, status=ResourceStatus.REJECTED)
    admin_stats = api_request(
        "GET", "/api/v1/resources/stats", headers=auth(context.admin)
    ).json()
    lecturer_stats = api_request(
        "GET", "/api/v1/resources/stats", headers=auth(context.lecturer)
    ).json()
    assert admin_stats == {
        "pending": 1, "approved": 1, "rejected": 1, "archived": 0, "total": 3
    }
    assert lecturer_stats == {
        "pending": 1, "approved": 1, "rejected": 0, "archived": 0, "total": 2
    }


def test_review_transaction_failure_does_not_partially_commit(context: ReviewContext) -> None:
    resource = add_resource(context, with_file=True)
    original_updated_at = resource.updated_at
    context.reviews.fail_save = True
    response = review(context, resource, "approved")
    assert response.status_code == 500
    assert resource.status == ResourceStatus.PENDING
    assert resource.approved_by is None and resource.approved_at is None
    assert resource.updated_at == original_updated_at
    assert context.reviews.list_for_resource(resource.id) == []


def test_review_missing_resource_returns_not_found(context: ReviewContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/resources/999999/review",
        json={"decision": "approved"},
        headers=auth(context.admin),
    )
    assert response.status_code == 404


def test_admin_history_missing_resource_returns_not_found(context: ReviewContext) -> None:
    response = api_request(
        "GET",
        "/api/v1/resources/999999/reviews",
        headers=auth(context.admin),
    )
    assert response.status_code == 404


def test_review_rejects_unknown_decision(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = api_request(
        "POST",
        f"/api/v1/resources/{resource.id}/review",
        json={"decision": "needs_changes", "reason": "Please correct this resource."},
        headers=auth(context.admin),
    )
    assert response.status_code == 422
    assert resource.status == ResourceStatus.PENDING


def test_rejection_reason_enforces_maximum_length(context: ReviewContext) -> None:
    resource = add_resource(context)
    response = review(context, resource, "rejected", reason="x" * 1001)
    assert response.status_code == 422
    assert resource.status == ResourceStatus.PENDING


def test_queue_filters_by_uploader(context: ReviewContext) -> None:
    own = add_resource(context)
    add_resource(context, uploader=context.other_lecturer)
    response = api_request(
        "GET",
        "/api/v1/resources/review-queue",
        params={"uploader_id": context.lecturer.id},
        headers=auth(context.admin),
    )
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["id"] == own.id
