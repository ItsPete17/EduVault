import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone

import pytest
from httpx import ASGITransport, AsyncClient, Response

from app.api.dependencies import (
    get_catalog_repository,
    get_resource_repository,
    get_user_repository,
)
from app.core.enums import ResourceStatus, UserRole
from app.core.security import create_access_token
from app.main import app
from app.models.resource import Resource
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.services.catalog import CatalogService
from tests.fakes import (
    InMemoryCatalogRepository,
    InMemoryResourceRepository,
    InMemoryUserRepository,
)


def api_request(method: str, path: str, **kwargs: object) -> Response:
    async def send() -> Response:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


@dataclass
class RepoContext:
    users: InMemoryUserRepository
    catalog: InMemoryCatalogRepository
    resources: InMemoryResourceRepository
    student: User
    lecturer: User
    other_lecturer: User
    admin: User
    category_id: int
    other_category_id: int
    subject_id: int
    other_subject_id: int


def add_user(users: InMemoryUserRepository, user_id: int, role: UserRole) -> User:
    user = User(
        id=user_id,
        full_name=f"{role.value.title()} {user_id}",
        email=f"{role.value}{user_id}@example.edu",
        hashed_password="not-used",
        role=role,
        is_active=True,
    )
    return users.create(user)


@pytest.fixture
def context() -> RepoContext:
    users = InMemoryUserRepository()
    student = add_user(users, 1, UserRole.STUDENT)
    lecturer = add_user(users, 2, UserRole.LECTURER)
    other_lecturer = add_user(users, 3, UserRole.LECTURER)
    admin = add_user(users, 4, UserRole.ADMIN)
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
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_catalog_repository] = lambda: catalog
    app.dependency_overrides[get_resource_repository] = lambda: resources
    yield RepoContext(
        users=users,
        catalog=catalog,
        resources=resources,
        student=student,
        lecturer=lecturer,
        other_lecturer=other_lecturer,
        admin=admin,
        category_id=category.id,
        other_category_id=other_category.id,
        subject_id=subject.id,
        other_subject_id=other_subject.id,
    )
    app.dependency_overrides.clear()


def auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}


def resource_payload(context: RepoContext, **overrides: object) -> dict[str, object]:
    return {
        "title": "Database Normalization Guide",
        "description": "Introduction to 1NF, 2NF, and 3NF.",
        "category_id": context.category_id,
        "subject_id": context.subject_id,
        **overrides,
    }


def add_resource(
    context: RepoContext,
    *,
    uploader: User | None = None,
    status: ResourceStatus = ResourceStatus.PENDING,
    title: str = "Database Normalization Guide",
    description: str = "Relational database design and normal forms.",
    category_id: int | None = None,
    subject_id: int | None = None,
) -> Resource:
    resource = Resource(
        title=title,
        description=description,
        uploader_id=(uploader or context.lecturer).id,
        category_id=category_id or context.category_id,
        subject_id=subject_id or context.subject_id,
        status=status,
        approved_by=context.admin.id if status == ResourceStatus.APPROVED else None,
        approved_at=datetime.now(timezone.utc) if status == ResourceStatus.APPROVED else None,
        rejection_reason="Please clarify the learning outcomes."
        if status == ResourceStatus.REJECTED
        else None,
    )
    return context.resources.create(resource)


def test_public_category_list_succeeds(context: RepoContext) -> None:
    response = api_request("GET", "/api/v1/categories")
    assert response.status_code == 200
    assert [item["name"] for item in response.json()] == ["Lab Materials", "Lecture Notes"]


@pytest.mark.parametrize("role_name", ["student", "lecturer"])
def test_non_admin_cannot_create_category(context: RepoContext, role_name: str) -> None:
    response = api_request(
        "POST",
        "/api/v1/categories",
        json={"name": "Assignments"},
        headers=auth(getattr(context, role_name)),
    )
    assert response.status_code == 403


def test_admin_can_create_category_and_slug_is_derived(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/categories",
        json={"name": "Course References"},
        headers=auth(context.admin),
    )
    assert response.status_code == 201
    assert response.json()["slug"] == "course-references"


def test_duplicate_category_is_rejected_case_insensitively(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/categories",
        json={"name": "LECTURE NOTES"},
        headers=auth(context.admin),
    )
    assert response.status_code == 409


def test_admin_can_update_category(context: RepoContext) -> None:
    response = api_request(
        "PATCH",
        f"/api/v1/categories/{context.category_id}",
        json={"name": "Study Notes"},
        headers=auth(context.admin),
    )
    assert response.status_code == 200
    assert response.json()["slug"] == "study-notes"


def test_referenced_category_cannot_be_deleted(context: RepoContext) -> None:
    add_resource(context)
    response = api_request(
        "DELETE", f"/api/v1/categories/{context.category_id}", headers=auth(context.admin)
    )
    assert response.status_code == 409
    assert "resources currently use it" in response.json()["detail"]


def test_unreferenced_category_can_be_deleted(context: RepoContext) -> None:
    response = api_request(
        "DELETE",
        f"/api/v1/categories/{context.other_category_id}",
        headers=auth(context.admin),
    )
    assert response.status_code == 204


def test_public_subject_list_succeeds(context: RepoContext) -> None:
    response = api_request("GET", "/api/v1/subjects")
    assert response.status_code == 200
    assert len(response.json()) == 2


@pytest.mark.parametrize("role_name", ["student", "lecturer"])
def test_non_admin_cannot_create_subject(context: RepoContext, role_name: str) -> None:
    response = api_request(
        "POST",
        "/api/v1/subjects",
        json={"name": "Computer Networks", "code": "NET301"},
        headers=auth(getattr(context, role_name)),
    )
    assert response.status_code == 403


def test_admin_can_create_subject_and_code_is_normalized(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/subjects",
        json={"name": "Computer Networks", "code": " net301 "},
        headers=auth(context.admin),
    )
    assert response.status_code == 201
    assert response.json()["code"] == "NET301"


def test_duplicate_subject_code_is_rejected(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/subjects",
        json={"name": "Advanced Databases", "code": "dbs301"},
        headers=auth(context.admin),
    )
    assert response.status_code == 409


def test_admin_can_update_subject(context: RepoContext) -> None:
    response = api_request(
        "PATCH",
        f"/api/v1/subjects/{context.subject_id}",
        json={"code": "dbs302"},
        headers=auth(context.admin),
    )
    assert response.status_code == 200
    assert response.json()["code"] == "DBS302"


def test_referenced_subject_cannot_be_deleted(context: RepoContext) -> None:
    add_resource(context)
    response = api_request(
        "DELETE", f"/api/v1/subjects/{context.subject_id}", headers=auth(context.admin)
    )
    assert response.status_code == 409


def test_student_cannot_create_resource(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/resources",
        json=resource_payload(context),
        headers=auth(context.student),
    )
    assert response.status_code == 403


def test_lecturer_can_create_resource_and_it_becomes_pending(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/resources",
        json=resource_payload(context),
        headers=auth(context.lecturer),
    )
    assert response.status_code == 201
    assert response.json()["status"] == "pending"
    assert response.json()["uploader"]["id"] == context.lecturer.id


@pytest.mark.parametrize("protected_field", ["status", "uploader_id", "approved_by"])
def test_lecturer_cannot_set_protected_resource_fields(
    context: RepoContext, protected_field: str
) -> None:
    response = api_request(
        "POST",
        "/api/v1/resources",
        json=resource_payload(context, **{protected_field: "approved" if protected_field == "status" else 4}),
        headers=auth(context.lecturer),
    )
    assert response.status_code == 422


def test_invalid_catalog_reference_is_rejected(context: RepoContext) -> None:
    response = api_request(
        "POST",
        "/api/v1/resources",
        json=resource_payload(context, category_id=999),
        headers=auth(context.lecturer),
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Category not found"


def test_lecturer_cannot_edit_another_lecturers_resource(context: RepoContext) -> None:
    resource = add_resource(context, uploader=context.other_lecturer)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Unauthorized change"},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 403


def test_lecturer_can_edit_owned_pending_resource(context: RepoContext) -> None:
    resource = add_resource(context)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Updated Normalization Guide"},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Updated Normalization Guide"
    assert response.json()["status"] == "pending"


def test_rejected_resource_edit_returns_to_pending(context: RepoContext) -> None:
    resource = add_resource(context, status=ResourceStatus.REJECTED)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"description": "Learning outcomes are now explicit."},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 200
    assert response.json()["status"] == "pending"
    assert response.json()["rejection_reason"] is None


def test_approved_resource_edit_returns_to_pending_and_clears_approval(
    context: RepoContext,
) -> None:
    resource = add_resource(context, status=ResourceStatus.APPROVED)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Materially Updated Guide"},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 200
    assert response.json()["status"] == "pending"
    stored = context.resources.get_by_id(resource.id)
    assert stored is not None and stored.approved_at is None and stored.approved_by is None


def test_lecturer_can_archive_owned_resource(context: RepoContext) -> None:
    resource = add_resource(context)
    response = api_request(
        "DELETE", f"/api/v1/resources/{resource.id}", headers=auth(context.lecturer)
    )
    assert response.status_code == 204
    assert context.resources.get_by_id(resource.id).status == ResourceStatus.ARCHIVED


def test_lecturer_cannot_edit_archived_resource(context: RepoContext) -> None:
    resource = add_resource(context, status=ResourceStatus.ARCHIVED)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Restore attempt"},
        headers=auth(context.lecturer),
    )
    assert response.status_code == 409


def test_public_resource_list_contains_approved_only(context: RepoContext) -> None:
    for resource_status in ResourceStatus:
        add_resource(context, status=resource_status, title=f"{resource_status.value} resource")
    response = api_request("GET", "/api/v1/resources")
    assert response.status_code == 200
    assert [item["status"] for item in response.json()["items"]] == ["approved"]


@pytest.mark.parametrize("term", ["normalization", "relational database"])
def test_public_resource_search_matches_title_or_description(
    context: RepoContext, term: str
) -> None:
    add_resource(context, status=ResourceStatus.APPROVED)
    add_resource(context, status=ResourceStatus.APPROVED, title="Network Security", description="TLS")
    response = api_request("GET", "/api/v1/resources", params={"search": term})
    assert response.status_code == 200
    assert response.json()["total"] == 1


def test_category_filter_works(context: RepoContext) -> None:
    add_resource(context, status=ResourceStatus.APPROVED)
    add_resource(
        context,
        status=ResourceStatus.APPROVED,
        category_id=context.other_category_id,
        title="Lab exercise",
    )
    response = api_request(
        "GET", "/api/v1/resources", params={"category_id": context.other_category_id}
    )
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["category"]["id"] == context.other_category_id


def test_subject_filter_works(context: RepoContext) -> None:
    add_resource(context, status=ResourceStatus.APPROVED)
    add_resource(
        context,
        status=ResourceStatus.APPROVED,
        subject_id=context.other_subject_id,
        title="Requirements Guide",
    )
    response = api_request(
        "GET", "/api/v1/resources", params={"subject_id": context.other_subject_id}
    )
    assert response.json()["total"] == 1


def test_pagination_returns_consistent_metadata(context: RepoContext) -> None:
    for number in range(5):
        add_resource(context, status=ResourceStatus.APPROVED, title=f"Guide {number}")
    response = api_request("GET", "/api/v1/resources", params={"page": 2, "size": 2})
    assert response.status_code == 200
    assert len(response.json()["items"]) == 2
    assert response.json()["total"] == 5
    assert response.json()["pages"] == 3


@pytest.mark.parametrize("params", [{"page": 0}, {"size": 0}, {"size": 101}])
def test_invalid_pagination_is_rejected(context: RepoContext, params: dict[str, int]) -> None:
    response = api_request("GET", "/api/v1/resources", params=params)
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("sort", "expected"),
    [("title_asc", ["Alpha Guide", "Zulu Guide"]), ("title_desc", ["Zulu Guide", "Alpha Guide"])],
)
def test_sorting_uses_allowlisted_options(
    context: RepoContext, sort: str, expected: list[str]
) -> None:
    add_resource(context, status=ResourceStatus.APPROVED, title="Zulu Guide")
    add_resource(context, status=ResourceStatus.APPROVED, title="Alpha Guide")
    response = api_request("GET", "/api/v1/resources", params={"sort": sort})
    assert [item["title"] for item in response.json()["items"]] == expected


def test_my_resources_returns_only_the_current_lecturers_records(context: RepoContext) -> None:
    add_resource(context)
    add_resource(context, uploader=context.other_lecturer, title="Other lecturer resource")
    response = api_request("GET", "/api/v1/resources/mine", headers=auth(context.lecturer))
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["uploader"]["id"] == context.lecturer.id


def test_lecturer_cannot_retrieve_another_lecturers_private_resource(
    context: RepoContext,
) -> None:
    resource = add_resource(context, uploader=context.other_lecturer)
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}", headers=auth(context.lecturer)
    )
    assert response.status_code == 404


def test_lecturer_can_retrieve_owned_private_resource(context: RepoContext) -> None:
    resource = add_resource(context, status=ResourceStatus.REJECTED)
    response = api_request(
        "GET", f"/api/v1/resources/{resource.id}", headers=auth(context.lecturer)
    )
    assert response.status_code == 200
    assert response.json()["rejection_reason"]


def test_anonymous_detail_hides_pending_and_shows_approved(context: RepoContext) -> None:
    pending = add_resource(context)
    approved = add_resource(context, status=ResourceStatus.APPROVED, title="Approved guide")
    assert api_request("GET", f"/api/v1/resources/{pending.id}").status_code == 404
    assert api_request("GET", f"/api/v1/resources/{approved.id}").status_code == 200


def test_admin_can_access_all_management_data(context: RepoContext) -> None:
    add_resource(context)
    add_resource(context, status=ResourceStatus.REJECTED)
    response = api_request("GET", "/api/v1/resources/manage", headers=auth(context.admin))
    assert response.status_code == 200
    assert response.json()["total"] == 2


def test_student_cannot_access_admin_management_data(context: RepoContext) -> None:
    response = api_request("GET", "/api/v1/resources/manage", headers=auth(context.student))
    assert response.status_code == 403


def test_admin_can_edit_any_resource(context: RepoContext) -> None:
    resource = add_resource(context, uploader=context.other_lecturer)
    response = api_request(
        "PATCH",
        f"/api/v1/resources/{resource.id}",
        json={"title": "Administrator corrected title"},
        headers=auth(context.admin),
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Administrator corrected title"
