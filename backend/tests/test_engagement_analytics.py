import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import pytest
from httpx import ASGITransport, AsyncClient, Response

from app.api.dependencies import (
    get_analytics_repository,
    get_catalog_repository,
    get_resource_repository,
    get_saved_resource_repository,
    get_user_repository,
    get_view_history_repository,
)
from app.core.enums import ResourceStatus, UserRole
from app.core.security import create_access_token
from app.main import app
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_view_history import ResourceViewHistory
from app.models.user import User
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.services.catalog import CatalogService
from tests.fakes import (
    InMemoryAnalyticsRepository,
    InMemoryCatalogRepository,
    InMemoryDownloadHistoryRepository,
    InMemoryResourceFileRepository,
    InMemoryResourceRepository,
    InMemorySavedResourceRepository,
    InMemoryUserRepository,
    InMemoryViewHistoryRepository,
)


def api_request(method: str, path: str, **kwargs: object) -> Response:
    async def send() -> Response:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


def auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}


def add_user(users: InMemoryUserRepository, role: UserRole, name: str) -> User:
    return users.create(
        User(
            full_name=name,
            email=f"{name.lower().replace(' ', '-')}@example.edu",
            hashed_password="not-used",
            role=role,
            is_active=True,
        )
    )


@dataclass
class EngagementContext:
    users: InMemoryUserRepository
    resources: InMemoryResourceRepository
    downloads: InMemoryDownloadHistoryRepository
    saved: InMemorySavedResourceRepository
    views: InMemoryViewHistoryRepository
    student: User
    other_student: User
    lecturer: User
    other_lecturer: User
    admin: User
    approved: Resource
    second_approved: Resource
    other_approved: Resource
    pending: Resource
    rejected: Resource
    archived: Resource


@pytest.fixture
def context() -> EngagementContext:
    users = InMemoryUserRepository()
    student = add_user(users, UserRole.STUDENT, "Primary Student")
    other_student = add_user(users, UserRole.STUDENT, "Other Student")
    lecturer = add_user(users, UserRole.LECTURER, "Primary Lecturer")
    other_lecturer = add_user(users, UserRole.LECTURER, "Other Lecturer")
    admin = add_user(users, UserRole.ADMIN, "Platform Administrator")
    catalog = InMemoryCatalogRepository()
    catalog_service = CatalogService(catalog)
    category = catalog_service.create_category(CategoryCreate(name="Lecture Notes"))
    subject = catalog_service.create_subject(
        SubjectCreate(name="Database Systems", code="DBS301")
    )
    resources = InMemoryResourceRepository(users, catalog)

    def add_resource(
        title: str,
        status: ResourceStatus,
        uploader: User = lecturer,
    ) -> Resource:
        return resources.create(
            Resource(
                title=title,
                description=f"{title} description",
                uploader_id=uploader.id,
                category_id=category.id,
                subject_id=subject.id,
                status=status,
                approved_by=admin.id if status == ResourceStatus.APPROVED else None,
                approved_at=datetime.now(timezone.utc)
                if status == ResourceStatus.APPROVED
                else None,
                rejection_reason="Please revise the examples."
                if status == ResourceStatus.REJECTED
                else None,
            )
        )

    approved = add_resource("Normalization Guide", ResourceStatus.APPROVED)
    second_approved = add_resource("Indexing Handbook", ResourceStatus.APPROVED)
    other_approved = add_resource(
        "Network Security Notes",
        ResourceStatus.APPROVED,
        other_lecturer,
    )
    pending = add_resource("Pending Lab", ResourceStatus.PENDING)
    rejected = add_resource("Rejected Slides", ResourceStatus.REJECTED)
    archived = add_resource("Archived Reference", ResourceStatus.ARCHIVED)
    files = InMemoryResourceFileRepository(resources)
    downloads = InMemoryDownloadHistoryRepository(resources, files)
    saved = InMemorySavedResourceRepository(resources)
    views = InMemoryViewHistoryRepository(resources)
    analytics = InMemoryAnalyticsRepository(users, resources, saved, views, downloads)

    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_catalog_repository] = lambda: catalog
    app.dependency_overrides[get_resource_repository] = lambda: resources
    app.dependency_overrides[get_saved_resource_repository] = lambda: saved
    app.dependency_overrides[get_view_history_repository] = lambda: views
    app.dependency_overrides[get_analytics_repository] = lambda: analytics
    yield EngagementContext(
        users=users,
        resources=resources,
        downloads=downloads,
        saved=saved,
        views=views,
        student=student,
        other_student=other_student,
        lecturer=lecturer,
        other_lecturer=other_lecturer,
        admin=admin,
        approved=approved,
        second_approved=second_approved,
        other_approved=other_approved,
        pending=pending,
        rejected=rejected,
        archived=archived,
    )
    app.dependency_overrides.clear()


def add_download(
    context: EngagementContext,
    user: User,
    resource: Resource,
    when: datetime | None = None,
) -> DownloadHistory:
    item = context.downloads.create(
        DownloadHistory(
            user_id=user.id,
            resource_id=resource.id,
            resource_file_id=None,
        )
    )
    if when is not None:
        item.downloaded_at = when
    return item


def add_view(
    context: EngagementContext,
    user: User,
    resource: Resource,
    when: datetime | None = None,
) -> ResourceViewHistory:
    viewed_at = when or datetime.now(timezone.utc)
    item, recorded = context.views.record_if_not_recent(
        ResourceViewHistory(
            user_id=user.id,
            resource_id=resource.id,
            viewed_at=viewed_at,
        ),
        viewed_at - timedelta(seconds=60),
    )
    assert recorded
    return item


def save(context: EngagementContext, user: User, resource: Resource) -> Response:
    return api_request(
        "POST",
        f"/api/v1/saved-resources/{resource.id}",
        headers=auth(user),
    )


def test_anonymous_cannot_save(context: EngagementContext) -> None:
    assert api_request("POST", f"/api/v1/saved-resources/{context.approved.id}").status_code == 401


def test_student_can_save_approved_resource(context: EngagementContext) -> None:
    response = save(context, context.student, context.approved)
    assert response.status_code == 201
    assert response.json()["resource"]["title"] == "Normalization Guide"


@pytest.mark.parametrize("resource_name", ["pending", "rejected", "archived"])
def test_user_cannot_save_private_resource(
    context: EngagementContext, resource_name: str
) -> None:
    assert save(context, context.student, getattr(context, resource_name)).status_code == 404


def test_duplicate_save_returns_controlled_conflict(context: EngagementContext) -> None:
    assert save(context, context.student, context.approved).status_code == 201
    response = save(context, context.student, context.approved)
    assert response.status_code == 409
    assert response.json()["detail"] == "This resource is already saved."


def test_user_can_remove_save(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    response = api_request(
        "DELETE",
        f"/api/v1/saved-resources/{context.approved.id}",
        headers=auth(context.student),
    )
    assert response.status_code == 204
    assert api_request("GET", "/api/v1/saved-resources", headers=auth(context.student)).json()["total"] == 0


def test_user_sees_only_own_saved_resources(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    save(context, context.other_student, context.other_approved)
    response = api_request("GET", "/api/v1/saved-resources", headers=auth(context.student))
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["resource"]["id"] == context.approved.id


def test_saved_list_pagination(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    save(context, context.student, context.second_approved)
    response = api_request(
        "GET",
        "/api/v1/saved-resources",
        params={"page": 2, "size": 1},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 2
    assert response.json()["pages"] == 2
    assert len(response.json()["items"]) == 1


def test_saved_sorting(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    first = context.saved.get_for_user(context.student.id, context.approved.id)
    save(context, context.student, context.second_approved)
    first.created_at -= timedelta(days=1)
    newest = api_request("GET", "/api/v1/saved-resources", headers=auth(context.student))
    oldest = api_request(
        "GET",
        "/api/v1/saved-resources",
        params={"sort": "oldest"},
        headers=auth(context.student),
    )
    assert newest.json()["items"][0]["resource"]["id"] == context.second_approved.id
    assert oldest.json()["items"][0]["resource"]["id"] == context.approved.id


def test_saved_search(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    save(context, context.student, context.second_approved)
    response = api_request(
        "GET",
        "/api/v1/saved-resources",
        params={"search": "normalization"},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 1


@pytest.mark.parametrize("private_status", [ResourceStatus.PENDING, ResourceStatus.REJECTED, ResourceStatus.ARCHIVED])
def test_saved_resource_becoming_pending_is_not_leaked(context: EngagementContext, private_status) -> None:
    save(context, context.student, context.approved)
    context.approved.status = private_status
    context.approved.title = "New private saved title"
    response = api_request("GET", "/api/v1/saved-resources", headers=auth(context.student))
    status = api_request(
        "GET",
        "/api/v1/saved-resources/status",
        params={"resource_ids": str(context.approved.id)},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 0
    assert status.json()["resource_ids"] == []
    assert len(context.saved.saved) == 1
    assert "New private saved title" not in response.text
    assert api_request("GET", "/api/v1/saved-resources", params={"search": "New private"}, headers=auth(context.student)).json()["total"] == 0


def test_reapproved_saved_resource_becomes_accessible(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    context.approved.status = ResourceStatus.PENDING
    assert api_request("GET", "/api/v1/saved-resources", headers=auth(context.student)).json()["total"] == 0
    context.approved.status = ResourceStatus.APPROVED
    assert api_request("GET", "/api/v1/saved-resources", headers=auth(context.student)).json()["total"] == 1


def test_saved_response_exposes_no_storage_fields(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    body = api_request("GET", "/api/v1/saved-resources", headers=auth(context.student)).text
    assert "storage_path" not in body and "stored_filename" not in body


def test_batch_saved_status_is_self_scoped(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    save(context, context.other_student, context.second_approved)
    response = api_request(
        "GET",
        "/api/v1/saved-resources/status",
        params={"resource_ids": f"{context.approved.id},{context.second_approved.id}"},
        headers=auth(context.student),
    )
    assert response.json()["resource_ids"] == [context.approved.id]


def test_batch_saved_status_rejects_more_than_one_hundred_entries(
    context: EngagementContext,
) -> None:
    response = api_request(
        "GET",
        "/api/v1/saved-resources/status",
        params={"resource_ids": ",".join([str(context.approved.id)] * 101)},
        headers=auth(context.student),
    )

    assert response.status_code == 422
    assert response.json()["detail"] == (
        "resource_ids must contain 1 to 100 positive integers"
    )


def test_anonymous_detail_visit_creates_no_view(context: EngagementContext) -> None:
    assert api_request("GET", f"/api/v1/resources/{context.approved.id}").status_code == 200
    assert context.views.views == {}


def test_failed_authorization_creates_no_view(context: EngagementContext) -> None:
    response = api_request(
        "POST",
        f"/api/v1/resources/{context.pending.id}/views",
        headers=auth(context.student),
    )
    assert response.status_code == 404
    assert context.views.views == {}


def test_student_approved_resource_view_records_event(context: EngagementContext) -> None:
    response = api_request(
        "POST",
        f"/api/v1/resources/{context.approved.id}/views",
        headers=auth(context.student),
    )
    assert response.status_code == 200
    assert response.json()["recorded"] is True
    assert len(context.views.views) == 1


def test_lecturer_own_private_view_records_event(context: EngagementContext) -> None:
    response = api_request(
        "POST",
        f"/api/v1/resources/{context.pending.id}/views",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 200
    assert response.json()["recorded"] is True


def test_student_pending_attempt_creates_no_view(context: EngagementContext) -> None:
    response = api_request(
        "POST",
        f"/api/v1/resources/{context.pending.id}/views",
        headers=auth(context.student),
    )
    assert response.status_code == 404
    assert len(context.views.views) == 0


def test_view_history_is_self_scoped(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    add_view(context, context.other_student, context.other_approved)
    response = api_request("GET", "/api/v1/view-history", headers=auth(context.student))
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["resource"]["id"] == context.approved.id


def test_view_duplicate_suppression_window(context: EngagementContext) -> None:
    first = api_request(
        "POST",
        f"/api/v1/resources/{context.approved.id}/views",
        headers=auth(context.student),
    )
    second = api_request(
        "POST",
        f"/api/v1/resources/{context.approved.id}/views",
        headers=auth(context.student),
    )
    assert first.json()["recorded"] is True
    assert second.json()["recorded"] is False
    assert len(context.views.views) == 1


def test_later_revisit_creates_another_view(context: EngagementContext) -> None:
    first = add_view(
        context,
        context.student,
        context.approved,
        datetime.now(timezone.utc) - timedelta(seconds=61),
    )
    response = api_request(
        "POST",
        f"/api/v1/resources/{context.approved.id}/views",
        headers=auth(context.student),
    )
    assert response.json()["recorded"] is True
    assert first.id != max(context.views.views)


def test_view_history_pagination(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    add_view(context, context.student, context.second_approved)
    response = api_request(
        "GET",
        "/api/v1/view-history",
        params={"page": 2, "size": 1},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 2
    assert response.json()["pages"] == 2


def test_view_history_sorting(context: EngagementContext) -> None:
    older = datetime.now(timezone.utc) - timedelta(days=2)
    add_view(context, context.student, context.approved, older)
    add_view(context, context.student, context.second_approved)
    response = api_request(
        "GET",
        "/api/v1/view-history",
        params={"sort": "oldest"},
        headers=auth(context.student),
    )
    assert response.json()["items"][0]["resource"]["id"] == context.approved.id


def test_resource_archival_retains_view_event(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    context.approved.status = ResourceStatus.ARCHIVED
    response = api_request("GET", "/api/v1/view-history", headers=auth(context.student))
    assert response.json()["total"] == 1
    assert len(context.views.views) == 1


@pytest.mark.parametrize("private_status", [ResourceStatus.PENDING, ResourceStatus.REJECTED, ResourceStatus.ARCHIVED])
def test_view_history_cannot_bypass_current_access(context: EngagementContext, private_status) -> None:
    add_view(context, context.student, context.approved)
    context.approved.status = private_status
    context.approved.title = "New private viewed title"
    response = api_request("GET", "/api/v1/view-history", headers=auth(context.student))
    item = response.json()["items"][0]
    assert item["available"] is False
    assert item["resource"] is None
    assert context.approved.title not in response.text
    assert api_request("GET", "/api/v1/view-history", params={"search": "New private"}, headers=auth(context.student)).json()["total"] == 0


def test_view_history_search_omits_private_metadata(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    context.approved.status = ResourceStatus.REJECTED
    response = api_request(
        "GET",
        "/api/v1/view-history",
        params={"search": "Normalization"},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 0


def test_student_analytics_is_self_scoped(context: EngagementContext) -> None:
    save(context, context.student, context.approved)
    add_download(context, context.student, context.approved)
    add_download(context, context.other_student, context.approved)
    add_view(context, context.student, context.approved)
    add_view(context, context.other_student, context.approved)
    response = api_request("GET", "/api/v1/analytics/me", headers=auth(context.student))
    assert response.json()["saved_resources"] == 1
    assert response.json()["total_downloads"] == 1
    assert response.json()["total_views"] == 1


def test_lecturer_analytics_counts_own_resources_only(context: EngagementContext) -> None:
    add_download(context, context.student, context.approved)
    add_download(context, context.student, context.other_approved)
    response = api_request(
        "GET", "/api/v1/analytics/lecturer", headers=auth(context.lecturer)
    )
    assert response.json()["total_downloads"] == 1
    assert response.json()["resources"]["total"] == 5


def test_lecturer_cannot_access_another_lecturers_analytics(
    context: EngagementContext,
) -> None:
    add_download(context, context.student, context.approved)
    response = api_request(
        "GET",
        "/api/v1/analytics/lecturer",
        params={"uploader_id": context.lecturer.id},
        headers=auth(context.other_lecturer),
    )
    assert response.json()["total_downloads"] == 0


def test_lecturer_analytics_exposes_no_student_identities(
    context: EngagementContext,
) -> None:
    add_download(context, context.student, context.approved)
    body = api_request(
        "GET", "/api/v1/analytics/lecturer", headers=auth(context.lecturer)
    ).text
    assert context.student.email not in body
    assert context.student.full_name not in body
    assert '"user_id"' not in body


def test_admin_analytics_returns_global_aggregates(context: EngagementContext) -> None:
    add_download(context, context.student, context.approved)
    add_download(context, context.student, context.other_approved)
    response = api_request("GET", "/api/v1/analytics/admin", headers=auth(context.admin))
    assert response.json()["total_downloads"] == 2
    assert response.json()["resources"]["total"] == 6
    assert response.json()["accounts"] == {
        "student": 2,
        "lecturer": 2,
        "admin": 1,
        "total": 5,
    }


def test_download_totals_are_accurate(context: EngagementContext) -> None:
    for _ in range(3):
        add_download(context, context.student, context.approved)
    response = api_request("GET", "/api/v1/analytics/me", headers=auth(context.student))
    assert response.json()["total_downloads"] == 3


def test_monthly_download_totals_use_utc_boundary(context: EngagementContext) -> None:
    add_download(context, context.student, context.approved)
    add_download(
        context,
        context.student,
        context.approved,
        datetime(2020, 1, 1, tzinfo=timezone.utc),
    )
    response = api_request("GET", "/api/v1/analytics/me", headers=auth(context.student))
    assert response.json()["total_downloads"] == 2
    assert response.json()["downloads_this_month"] == 1


def test_view_totals_are_accurate(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    add_view(context, context.student, context.second_approved)
    response = api_request("GET", "/api/v1/analytics/me", headers=auth(context.student))
    assert response.json()["total_views"] == 2


def test_monthly_view_totals_use_utc_boundary(context: EngagementContext) -> None:
    add_view(
        context,
        context.student,
        context.approved,
        datetime(2020, 1, 1, tzinfo=timezone.utc),
    )
    add_view(context, context.student, context.second_approved)
    response = api_request("GET", "/api/v1/analytics/me", headers=auth(context.student))
    assert response.json()["total_views"] == 2
    assert response.json()["views_this_month"] == 1


def test_top_downloaded_ordering(context: EngagementContext) -> None:
    add_download(context, context.student, context.approved)
    add_download(context, context.student, context.second_approved)
    add_download(context, context.other_student, context.second_approved)
    response = api_request(
        "GET", "/api/v1/analytics/lecturer", headers=auth(context.lecturer)
    )
    assert response.json()["top_downloaded"][0]["id"] == context.second_approved.id
    assert response.json()["top_downloaded"][0]["count"] == 2


def test_top_viewed_ordering(context: EngagementContext) -> None:
    add_view(context, context.student, context.approved)
    add_view(context, context.student, context.second_approved)
    add_view(context, context.other_student, context.second_approved)
    response = api_request(
        "GET", "/api/v1/analytics/lecturer", headers=auth(context.lecturer)
    )
    assert response.json()["top_viewed"][0]["id"] == context.second_approved.id
    assert response.json()["top_viewed"][0]["count"] == 2


def test_resource_status_counts_remain_accurate(context: EngagementContext) -> None:
    response = api_request(
        "GET", "/api/v1/analytics/lecturer", headers=auth(context.lecturer)
    )
    assert response.json()["resources"] == {
        "pending": 1,
        "approved": 2,
        "rejected": 1,
        "archived": 1,
        "total": 5,
    }


def test_admin_top_resources_exclude_archived_private_content(
    context: EngagementContext,
) -> None:
    add_download(context, context.student, context.archived)
    add_download(context, context.student, context.approved)
    response = api_request("GET", "/api/v1/analytics/admin", headers=auth(context.admin))
    assert [item["id"] for item in response.json()["top_downloaded"]] == [
        context.approved.id
    ]


@pytest.mark.parametrize(
    ("path", "user", "expected"),
    [
        ("/api/v1/analytics/me", None, 401),
        ("/api/v1/analytics/lecturer", "student", 403),
        ("/api/v1/analytics/admin", "lecturer", 403),
    ],
)
def test_analytics_authorization(
    context: EngagementContext,
    path: str,
    user: str | None,
    expected: int,
) -> None:
    headers = auth(getattr(context, user)) if user else None
    assert api_request("GET", path, headers=headers).status_code == expected
