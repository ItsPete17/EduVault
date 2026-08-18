import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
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
from app.core.config import settings
from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import StorageOperationError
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
MP4_BYTES = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2"


def zip_bytes(entries: dict[str, bytes] | None = None) -> bytes:
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for name, content in (entries or {"notes.txt": b"Study notes"}).items():
            archive.writestr(name, content)
    return output.getvalue()


DOCX_BYTES = zip_bytes(
    {
        "[Content_Types].xml": b"<Types />",
        "word/document.xml": b"<document />",
    }
)
PPTX_BYTES = zip_bytes(
    {
        "[Content_Types].xml": b"<Types />",
        "ppt/presentation.xml": b"<presentation />",
    }
)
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
class FileContext:
    users: InMemoryUserRepository
    resources: InMemoryResourceRepository
    files: InMemoryResourceFileRepository
    history: InMemoryDownloadHistoryRepository
    storage: LocalStorageService
    storage_root: Path
    student: User
    lecturer: User
    other_lecturer: User
    admin: User
    resource: Resource
    other_resource: Resource


@pytest.fixture
def context(tmp_path: Path) -> FileContext:
    users = InMemoryUserRepository()
    student = add_user(users, UserRole.STUDENT)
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
                description="Private attachment test resource.",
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
    storage_root = tmp_path / "private-storage"
    storage = LocalStorageService(storage_root)
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_catalog_repository] = lambda: catalog
    app.dependency_overrides[get_resource_repository] = lambda: resources
    app.dependency_overrides[get_resource_file_repository] = lambda: files
    app.dependency_overrides[get_download_history_repository] = lambda: history
    app.dependency_overrides[get_storage_service] = lambda: storage
    yield FileContext(
        users=users,
        resources=resources,
        files=files,
        history=history,
        storage=storage,
        storage_root=storage_root,
        student=student,
        lecturer=lecturer,
        other_lecturer=other_lecturer,
        admin=admin,
        resource=resource,
        other_resource=other_resource,
    )
    app.dependency_overrides.clear()


def upload(
    context: FileContext,
    *,
    resource: Resource | None = None,
    user: User | None = None,
    filename: str = "guide.pdf",
    content: bytes = PDF_BYTES,
    mime_type: str = "application/pdf",
) -> Response:
    target = resource or context.resource
    return api_request(
        "POST",
        f"/api/v1/resources/{target.id}/files",
        files={"file": (filename, content, mime_type)},
        headers=auth(user or context.lecturer),
    )


def approve(context: FileContext, resource: Resource | None = None) -> Resource:
    target = resource or context.resource
    target.status = ResourceStatus.APPROVED
    target.approved_by = context.admin.id
    target.approved_at = datetime.now(timezone.utc)
    target.rejection_reason = None
    return context.resources.save(target)


def test_file_policy_is_public_and_uses_configuration(context: FileContext) -> None:
    response = api_request("GET", "/api/v1/resources/file-policy")
    assert response.status_code == 200
    assert response.json()["max_upload_size_mb"] == settings.max_upload_size_mb
    assert response.json()["allowed_extensions"] == [
        "pdf", "doc", "docx", "ppt", "pptx", "zip", "mp4"
    ]


def test_student_cannot_upload_attachment(context: FileContext) -> None:
    assert upload(context, user=context.student).status_code == 403


def test_lecturer_can_upload_to_own_resource(context: FileContext) -> None:
    response = upload(context)
    assert response.status_code == 201
    assert response.json()["original_filename"] == "guide.pdf"


def test_lecturer_cannot_upload_to_another_lecturers_resource(
    context: FileContext,
) -> None:
    response = upload(context, resource=context.other_resource)
    assert response.status_code == 403
    assert "permission" in response.json()["detail"]


def test_admin_can_upload_to_any_non_archived_resource(context: FileContext) -> None:
    assert upload(context, resource=context.other_resource, user=context.admin).status_code == 201


def test_archived_resource_rejects_upload(context: FileContext) -> None:
    context.resource.status = ResourceStatus.ARCHIVED
    response = upload(context)
    assert response.status_code == 409
    assert response.json()["detail"] == "This resource is archived and cannot be modified."


def test_unsupported_extension_is_rejected(context: FileContext) -> None:
    response = upload(
        context, filename="malware.exe", content=b"MZ", mime_type="application/octet-stream"
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "File type is not supported."


def test_oversized_file_is_rejected_and_staging_is_cleaned(
    context: FileContext, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "max_upload_size_mb", 1)
    response = upload(context, content=PDF_BYTES + b"0" * (1024 * 1024))
    assert response.status_code == 413
    assert "1 MB" in response.json()["detail"]
    assert not list(context.storage_root.rglob("*.upload"))


@pytest.mark.parametrize(
    ("filename", "content", "mime_type"),
    [
        ("fake.pdf", b"not a pdf", "application/pdf"),
        ("fake.docx", ZIP_BYTES, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("fake.pptx", DOCX_BYTES, "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
        ("fake.mp4", PDF_BYTES, "video/mp4"),
        ("fake.pdf", PDF_BYTES, "video/mp4"),
    ],
)
def test_spoofed_or_mismatched_content_is_rejected(
    context: FileContext, filename: str, content: bytes, mime_type: str
) -> None:
    response = upload(context, filename=filename, content=content, mime_type=mime_type)
    assert response.status_code == 422
    assert response.json()["detail"] == "The uploaded content does not match its file type."


@pytest.mark.parametrize(
    ("filename", "content", "mime_type", "expected_mime"),
    [
        ("guide.pdf", PDF_BYTES, "application/pdf", "application/pdf"),
        (
            "guide.docx",
            DOCX_BYTES,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
        (
            "slides.pptx",
            PPTX_BYTES,
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
        ("examples.zip", ZIP_BYTES, "application/zip", "application/zip"),
        ("lecture.mp4", MP4_BYTES, "video/mp4", "video/mp4"),
    ],
)
def test_supported_file_structures_are_accepted(
    context: FileContext,
    filename: str,
    content: bytes,
    mime_type: str,
    expected_mime: str,
) -> None:
    response = upload(context, filename=filename, content=content, mime_type=mime_type)
    assert response.status_code == 201
    assert response.json()["mime_type"] == expected_mime
    assert response.json()["file_size"] == len(content)


def test_resource_file_record_uses_generated_private_name(context: FileContext) -> None:
    response = upload(context, filename="normalization-guide.pdf")
    attachment = context.files.files[response.json()["id"]]
    assert attachment.original_filename == "normalization-guide.pdf"
    assert attachment.stored_filename != attachment.original_filename
    assert attachment.stored_filename.endswith(".pdf")
    assert attachment.storage_path == (
        f"resources/{context.resource.id}/{attachment.stored_filename}"
    )
    assert context.storage.exists(attachment.storage_path)
    assert "storage_path" not in response.json()
    assert "stored_filename" not in response.json()


def test_path_traversal_filename_cannot_escape_storage_root(context: FileContext) -> None:
    response = upload(context, filename="../../secret.pdf")
    assert response.status_code == 201
    assert response.json()["original_filename"] == "secret.pdf"
    attachment = context.files.files[response.json()["id"]]
    stored_path = (context.storage_root / attachment.storage_path).resolve()
    assert context.storage_root.resolve() in stored_path.parents


def test_multiple_attachments_belong_to_one_resource(context: FileContext) -> None:
    assert upload(context).status_code == 201
    assert upload(context, filename="exercises.zip", content=ZIP_BYTES, mime_type="application/zip").status_code == 201
    response = api_request(
        "GET", f"/api/v1/resources/{context.resource.id}/files", headers=auth(context.lecturer)
    )
    assert response.status_code == 200
    assert [item["original_filename"] for item in response.json()] == [
        "guide.pdf", "exercises.zip"
    ]


def test_public_can_list_approved_attachment_metadata(context: FileContext) -> None:
    upload(context)
    approve(context)
    response = api_request("GET", f"/api/v1/resources/{context.resource.id}/files")
    assert response.status_code == 200
    assert response.json()[0]["original_filename"] == "guide.pdf"
    assert "storage_path" not in response.json()[0]


def test_public_cannot_list_pending_attachment_metadata(context: FileContext) -> None:
    upload(context)
    assert api_request("GET", f"/api/v1/resources/{context.resource.id}/files").status_code == 404


def test_anonymous_cannot_download_files(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    approve(context)
    response = api_request(
        "GET", f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download"
    )
    assert response.status_code == 401


def test_student_can_download_approved_attachment(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    approve(context)
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download",
        headers=auth(context.student),
    )
    assert response.status_code == 200
    assert response.content == PDF_BYTES
    assert "guide.pdf" in response.headers["content-disposition"]


def test_student_cannot_download_pending_attachment(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download",
        headers=auth(context.student),
    )
    assert response.status_code == 404


def test_lecturer_owner_can_download_own_pending_attachment(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 200


def test_lecturer_cannot_download_another_lecturers_private_attachment(
    context: FileContext,
) -> None:
    attachment_id = upload(
        context, resource=context.other_resource, user=context.other_lecturer
    ).json()["id"]
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.other_resource.id}/files/{attachment_id}/download",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 404


def test_admin_can_download_private_attachment(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download",
        headers=auth(context.admin),
    )
    assert response.status_code == 200


def test_file_id_must_belong_to_resource_id(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.other_resource.id}/files/{attachment_id}/download",
        headers=auth(context.admin),
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Attachment not found."


def test_lecturer_can_delete_own_attachment_and_physical_file(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    storage_key = context.files.files[attachment_id].storage_path
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 204
    assert attachment_id not in context.files.files
    assert not context.storage.exists(storage_key)


def test_student_cannot_delete_attachment(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}",
        headers=auth(context.student),
    )
    assert response.status_code == 403


def test_lecturer_cannot_delete_another_lecturers_attachment(
    context: FileContext,
) -> None:
    attachment_id = upload(
        context, resource=context.other_resource, user=context.other_lecturer
    ).json()["id"]
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.other_resource.id}/files/{attachment_id}",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 403


@pytest.mark.parametrize("starting_status", [ResourceStatus.APPROVED, ResourceStatus.REJECTED])
def test_attachment_upload_returns_reviewed_resource_to_pending_and_clears_metadata(
    context: FileContext, starting_status: ResourceStatus
) -> None:
    context.resource.status = starting_status
    context.resource.approved_by = context.admin.id
    context.resource.approved_at = datetime.now(timezone.utc)
    context.resource.rejection_reason = "Needs changes"
    response = upload(context)
    assert response.status_code == 201
    assert context.resource.status == ResourceStatus.PENDING
    assert context.resource.approved_by is None
    assert context.resource.approved_at is None
    assert context.resource.rejection_reason is None


def test_attachment_delete_returns_approved_resource_to_pending(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    approve(context)
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 204
    assert context.resource.status == ResourceStatus.PENDING
    assert context.resource.approved_by is None


def test_missing_physical_file_returns_controlled_error(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    approve(context)
    attachment = context.files.files[attachment_id]
    context.storage.delete(attachment.storage_path)
    response = api_request(
        "GET",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}/download",
        headers=auth(context.student),
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Attachment file is unavailable."}
    assert str(context.storage_root) not in response.text


class FailingPromoteStorage(LocalStorageService):
    def promote(self, staged_key: str, destination_key: str) -> None:
        raise StorageOperationError("simulated storage failure")


def test_storage_failure_does_not_create_dangling_metadata(context: FileContext) -> None:
    failing = FailingPromoteStorage(context.storage_root)
    app.dependency_overrides[get_storage_service] = lambda: failing
    response = upload(context)
    assert response.status_code == 500
    assert not context.files.files
    assert not list(context.storage_root.rglob("*.upload"))


def test_database_failure_cleans_newly_stored_file(context: FileContext) -> None:
    context.files.fail_create = True
    response = upload(context)
    assert response.status_code == 500
    assert not context.files.files
    assert not [path for path in context.storage_root.rglob("*") if path.is_file()]


def test_delete_database_failure_restores_only_file_copy(context: FileContext) -> None:
    attachment_id = upload(context).json()["id"]
    storage_key = context.files.files[attachment_id].storage_path
    context.files.fail_delete = True
    response = api_request(
        "DELETE",
        f"/api/v1/resources/{context.resource.id}/files/{attachment_id}",
        headers=auth(context.lecturer),
    )
    assert response.status_code == 500
    assert attachment_id in context.files.files
    assert context.storage.exists(storage_key)
