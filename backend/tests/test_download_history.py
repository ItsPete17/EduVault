import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from httpx import ASGITransport, AsyncClient, Response

from app.api.dependencies import (
    get_catalog_repository,
    get_download_history_repository,
    get_resource_file_repository,
    get_resource_repository,
    get_storage_service,
    get_user_repository,
)
from app.core.enums import ResourceStatus, UserRole
from app.core.security import create_access_token
from app.main import app
from app.models.resource import Resource
from app.models.user import User
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.services.catalog import CatalogService
from app.services.storage import LocalStorageService
from tests.fakes import (
    InMemoryCatalogRepository,
    InMemoryDownloadHistoryRepository,
    InMemoryResourceFileRepository,
    InMemoryResourceRepository,
    InMemoryUserRepository,
)


PDF_BYTES = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF"


def zip_bytes() -> bytes:
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.writestr("notes.txt", b"Study notes")
    return output.getvalue()


ZIP_BYTES = zip_bytes()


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
class DownloadContext:
    users: InMemoryUserRepository
    resources: InMemoryResourceRepository
    files: InMemoryResourceFileRepository
    history: InMemoryDownloadHistoryRepository
    storage: LocalStorageService
    student: User
    other_student: User
    lecturer: User
    other_lecturer: User
    admin: User
    resource: Resource
    other_resource: Resource


@pytest.fixture
def context(tmp_path: Path) -> DownloadContext:
    users = InMemoryUserRepository()
    student = add_user(users, UserRole.STUDENT)
    other_student = add_user(users, UserRole.STUDENT)
    lecturer = add_user(users, UserRole.LECTURER)
    other_lecturer = add_user(users, UserRole.LECTURER)
    admin = add_user(users, UserRole.ADMIN)
    catalog = InMemoryCatalogRepository()
    catalog_service = CatalogService(catalog)
    category = catalog_service.create_category(CategoryCreate(name="Lecture Notes"))
    subject = catalog_service.create_subject(
        SubjectCreate(name="Database Systems", code="DBS301")
    )
    resources = InMemoryResourceRepository(users, catalog)

    def make_resource(uploader: User, title: str) -> Resource:
        return resources.create(
            Resource(
                title=title,
                description="Download history and preview test resource.",
                uploader_id=uploader.id,
                category_id=category.id,
                subject_id=subject.id,
                status=ResourceStatus.PENDING,
                approved_by=None,
                approved_at=None,
                rejection_reason=None,
            )
        )

    resource = make_resource(lecturer, "Normalization Guide")
    other_resource = make_resource(other_lecturer, "Networks Guide")
    files = InMemoryResourceFileRepository(resources)
    history = InMemoryDownloadHistoryRepository(resources, files)
    storage = LocalStorageService(tmp_path / "private-storage")
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_catalog_repository] = lambda: catalog
    app.dependency_overrides[get_resource_repository] = lambda: resources
    app.dependency_overrides[get_resource_file_repository] = lambda: files
    app.dependency_overrides[get_download_history_repository] = lambda: history
    app.dependency_overrides[get_storage_service] = lambda: storage
    yield DownloadContext(
        users=users,
        resources=resources,
        files=files,
        history=history,
        storage=storage,
        student=student,
        other_student=other_student,
        lecturer=lecturer,
        other_lecturer=other_lecturer,
        admin=admin,
        resource=resource,
        other_resource=other_resource,
    )
    app.dependency_overrides.clear()


def upload(
    context: DownloadContext,
    *,
    resource: Resource | None = None,
    user: User | None = None,
    filename: str = "guide.pdf",
    content: bytes = PDF_BYTES,
    mime_type: str = "application/pdf",
) -> int:
    target = resource or context.resource
    response = api_request(
        "POST",
        f"/api/v1/resources/{target.id}/files",
        files={"file": (filename, content, mime_type)},
        headers=auth(user or context.lecturer),
    )
    assert response.status_code == 201
    return response.json()["id"]


def approve(context: DownloadContext, resource: Resource | None = None) -> None:
    target = resource or context.resource
    target.status = ResourceStatus.APPROVED
    target.approved_by = context.admin.id
    target.approved_at = datetime.now(timezone.utc)
    context.resources.save(target)


def download(
    context: DownloadContext,
    file_id: int,
    *,
    user: User | None = None,
    resource: Resource | None = None,
) -> Response:
    target = resource or context.resource
    return api_request(
        "GET",
        f"/api/v1/resources/{target.id}/files/{file_id}/download",
        headers=auth(user or context.student),
    )


def preview(
    context: DownloadContext,
    file_id: int,
    *,
    user: User | None = None,
    resource: Resource | None = None,
) -> Response:
    target = resource or context.resource
    return api_request(
        "GET",
        f"/api/v1/resources/{target.id}/files/{file_id}/preview",
        headers=auth(user or context.student),
    )


def test_anonymous_download_does_not_create_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    response = api_request(
        "GET", f"/api/v1/resources/{context.resource.id}/files/{file_id}/download"
    )
    assert response.status_code == 401
    assert context.history.history == {}


def test_unauthorized_student_download_does_not_create_history(context: DownloadContext) -> None:
    file_id = upload(context)
    assert download(context, file_id).status_code == 404
    assert context.history.history == {}


def test_missing_attachment_does_not_create_history(context: DownloadContext) -> None:
    approve(context)
    assert download(context, 999999).status_code == 404
    assert context.history.history == {}


def test_missing_physical_file_does_not_create_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    context.storage.delete(context.files.files[file_id].storage_path)
    assert download(context, file_id).status_code == 404
    assert context.history.history == {}


def test_successful_student_download_creates_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    assert download(context, file_id).status_code == 200
    event = next(iter(context.history.history.values()))
    assert event.user_id == context.student.id
    assert event.resource_id == context.resource.id
    assert event.resource_file_id == file_id


def test_successful_lecturer_download_creates_history(context: DownloadContext) -> None:
    file_id = upload(context)
    assert download(context, file_id, user=context.lecturer).status_code == 200
    assert next(iter(context.history.history.values())).user_id == context.lecturer.id


def test_successful_admin_download_creates_history(context: DownloadContext) -> None:
    file_id = upload(context)
    assert download(context, file_id, user=context.admin).status_code == 200
    assert next(iter(context.history.history.values())).user_id == context.admin.id


def test_repeated_downloads_create_separate_events(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    assert download(context, file_id).status_code == 200
    assert download(context, file_id).status_code == 200
    assert len(context.history.history) == 2


def test_user_history_returns_own_events_only(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    download(context, file_id, user=context.other_student)
    response = api_request("GET", "/api/v1/download-history", headers=auth(context.student))
    assert response.status_code == 200
    assert response.json()["total"] == 1


def test_user_id_query_cannot_retrieve_another_users_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id, user=context.other_student)
    response = api_request(
        "GET",
        "/api/v1/download-history",
        params={"user_id": context.other_student.id},
        headers=auth(context.student),
    )
    assert response.status_code == 200
    assert response.json()["items"] == []


def test_history_pagination_works(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    for _ in range(5):
        download(context, file_id)
    response = api_request(
        "GET",
        "/api/v1/download-history",
        params={"page": 2, "size": 2},
        headers=auth(context.student),
    )
    assert response.json()["total"] == 5
    assert response.json()["pages"] == 3
    assert len(response.json()["items"]) == 2


def test_history_sorting_works(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    download(context, file_id)
    events = list(context.history.history.values())
    events[0].downloaded_at = datetime.now(timezone.utc) - timedelta(days=2)
    events[1].downloaded_at = datetime.now(timezone.utc)
    oldest = api_request(
        "GET",
        "/api/v1/download-history",
        params={"sort": "oldest"},
        headers=auth(context.student),
    ).json()
    assert [item["id"] for item in oldest["items"]] == [events[0].id, events[1].id]


def test_history_preserves_useful_resource_metadata(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    item = api_request(
        "GET", "/api/v1/download-history", headers=auth(context.student)
    ).json()["items"][0]
    assert item["resource"]["title"] == "Normalization Guide"
    assert item["resource"]["category"]["name"] == "Lecture Notes"
    assert item["resource"]["subject"]["code"] == "DBS301"
    assert item["file"]["original_filename"] == "guide.pdf"


def test_archived_resource_does_not_erase_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    context.resource.status = ResourceStatus.ARCHIVED
    context.resources.save(context.resource)
    item = api_request(
        "GET", "/api/v1/download-history", headers=auth(context.student)
    ).json()["items"][0]
    assert item["resource"] is None and item["available"] is False
    assert item["snapshot"]["resource_title"] == "Normalization Guide"


def test_attachment_deletion_keeps_history_page_usable(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.resource.id}/files/{file_id}",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 204
    item = api_request(
        "GET", "/api/v1/download-history", headers=auth(context.student)
    ).json()["items"][0]
    assert item["snapshot"]["resource_title"] == "Normalization Guide"
    assert item["snapshot"]["original_filename"] == "guide.pdf"
    assert item["file"] is None


def test_internal_storage_fields_are_not_exposed(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    response = api_request("GET", "/api/v1/download-history", headers=auth(context.student))
    assert "storage_path" not in response.text
    assert "stored_filename" not in response.text


def test_history_api_requires_authentication(context: DownloadContext) -> None:
    assert api_request("GET", "/api/v1/download-history").status_code == 401


def test_anonymous_cannot_preview_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    response = api_request(
        "GET", f"/api/v1/resources/{context.resource.id}/files/{file_id}/preview"
    )
    assert response.status_code == 401


def test_student_can_preview_approved_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    response = preview(context, file_id)
    assert response.status_code == 200
    assert response.content == PDF_BYTES


def test_student_cannot_preview_pending_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    assert preview(context, file_id).status_code == 404


def test_lecturer_owner_can_preview_own_pending_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    assert preview(context, file_id, user=context.lecturer).status_code == 200


def test_lecturer_cannot_preview_another_lecturers_private_pdf(
    context: DownloadContext,
) -> None:
    file_id = upload(
        context,
        resource=context.other_resource,
        user=context.other_lecturer,
    )
    assert preview(
        context,
        file_id,
        user=context.lecturer,
        resource=context.other_resource,
    ).status_code == 404


def test_admin_can_preview_private_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    assert preview(context, file_id, user=context.admin).status_code == 200


def test_preview_resource_file_mismatch_fails(context: DownloadContext) -> None:
    file_id = upload(context)
    assert preview(
        context,
        file_id,
        user=context.admin,
        resource=context.other_resource,
    ).status_code == 404


def test_non_pdf_preview_fails_cleanly(context: DownloadContext) -> None:
    file_id = upload(
        context,
        filename="materials.zip",
        content=ZIP_BYTES,
        mime_type="application/zip",
    )
    response = preview(context, file_id, user=context.lecturer)
    assert response.status_code == 422
    assert response.json()["detail"] == "This PDF is not available for preview."


def test_missing_physical_pdf_fails_cleanly(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    context.storage.delete(context.files.files[file_id].storage_path)
    assert preview(context, file_id).status_code == 404


def test_preview_response_uses_application_pdf(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    assert preview(context, file_id).headers["content-type"] == "application/pdf"


def test_preview_response_uses_inline_disposition(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    assert preview(context, file_id).headers["content-disposition"].startswith("inline;")


def test_preview_does_not_create_download_history(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    assert preview(context, file_id).status_code == 200
    assert context.history.history == {}


def test_preview_does_not_expose_storage_path(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    response = preview(context, file_id)
    assert "storage_path" not in str(response.headers)
    assert "resources/" not in str(response.headers)


def test_history_search_matches_resource_and_filename(context: DownloadContext) -> None:
    file_id = upload(context)
    approve(context)
    download(context, file_id)
    by_resource = api_request(
        "GET",
        "/api/v1/download-history",
        params={"search": "Normalization"},
        headers=auth(context.student),
    )
    by_file = api_request(
        "GET",
        "/api/v1/download-history",
        params={"search": "guide.pdf"},
        headers=auth(context.student),
    )
    assert by_resource.json()["total"] == 1
    assert by_file.json()["total"] == 1
