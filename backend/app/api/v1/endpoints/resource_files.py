from collections.abc import Iterator
from typing import Annotated, BinaryIO
from urllib.parse import quote
import unicodedata

from fastapi import APIRouter, Depends, File, UploadFile, status
from fastapi.responses import Response, StreamingResponse

from app.api.dependencies import (
    get_download_history_repository,
    get_optional_current_user,
    get_resource_file_repository,
    get_resource_repository,
    get_storage_service,
    require_roles,
)
from app.core.config import settings
from app.core.enums import UserRole
from app.core.rate_limit import enforce_upload_rate_limit
from app.models.resource_file import ResourceFile
from app.models.user import User
from app.repositories.download_history import DownloadHistoryRepository
from app.repositories.resource import ResourceRepository
from app.repositories.resource_file import ResourceFileRepository
from app.schemas.resource_file import ResourceFilePolicy, ResourceFileRead
from app.services.download_history import DownloadHistoryService
from app.services.file_validation import FileValidator
from app.services.resource_file import ResourceFileService
from app.services.storage import CHUNK_SIZE, StorageService


router = APIRouter(prefix="/resources")
attachment_manager = require_roles(UserRole.LECTURER, UserRole.ADMIN)
authenticated_user = require_roles(UserRole.STUDENT, UserRole.LECTURER, UserRole.ADMIN)


def get_service(
    resources: ResourceRepository,
    files: ResourceFileRepository,
    storage: StorageService,
) -> ResourceFileService:
    return ResourceFileService(
        resources,
        files,
        storage,
        max_upload_size_bytes=settings.max_upload_size_bytes,
        max_upload_size_mb=settings.max_upload_size_mb,
    )


def stream_chunks(stream: BinaryIO) -> Iterator[bytes]:
    try:
        while chunk := stream.read(CHUNK_SIZE):
            yield chunk
    finally:
        stream.close()


def content_disposition(
    filename: str, extension: str, *, disposition: str = "attachment"
) -> str:
    ascii_name = unicodedata.normalize("NFKD", filename).encode("ascii", "ignore").decode()
    ascii_name = "".join(
        character for character in ascii_name if character >= " " and character not in {'"', "\\"}
    ).strip()
    fallback = ascii_name or f"attachment.{extension}"
    return f"{disposition}; filename=\"{fallback}\"; filename*=UTF-8''{quote(filename, safe='')}"


@router.get("/file-policy", response_model=ResourceFilePolicy, summary="Read attachment policy")
def read_file_policy() -> ResourceFilePolicy:
    return ResourceFilePolicy(
        allowed_extensions=FileValidator.supported_extensions(),
        max_upload_size_bytes=settings.max_upload_size_bytes,
        max_upload_size_mb=settings.max_upload_size_mb,
    )


@router.get("/{resource_id}/files", response_model=list[ResourceFileRead])
def list_resource_files(
    resource_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)],
) -> list[ResourceFile]:
    return get_service(resources, files, storage).list_visible(resource_id, current_user)


@router.post(
    "/{resource_id}/files",
    response_model=ResourceFileRead,
    status_code=status.HTTP_201_CREATED,
)
def upload_resource_file(
    resource_id: int,
    file: Annotated[UploadFile, File(description="One supported learning-resource file")],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    current_user: Annotated[User, Depends(attachment_manager)],
    _: Annotated[None, Depends(enforce_upload_rate_limit)],
) -> ResourceFile:
    return get_service(resources, files, storage).upload(
        current_user,
        resource_id,
        file.file,
        file.filename,
        file.content_type,
    )


@router.get("/{resource_id}/files/{file_id}/download")
def download_resource_file(
    resource_id: int,
    file_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    history: Annotated[
        DownloadHistoryRepository, Depends(get_download_history_repository)
    ],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    current_user: Annotated[User, Depends(authenticated_user)],
) -> StreamingResponse:
    download = get_service(resources, files, storage).open_download(
        current_user, resource_id, file_id
    )
    try:
        DownloadHistoryService(history).record_transfer(
            current_user, download.resource, download.attachment
        )
    except Exception:
        download.stream.close()
        raise
    attachment = download.attachment
    return StreamingResponse(
        stream_chunks(download.stream),
        media_type=attachment.mime_type,
        headers={
            "Content-Disposition": content_disposition(
                attachment.original_filename, attachment.extension
            ),
            "Content-Length": str(attachment.file_size),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{resource_id}/files/{file_id}/preview")
def preview_resource_file(
    resource_id: int,
    file_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    current_user: Annotated[User, Depends(authenticated_user)],
) -> StreamingResponse:
    preview = get_service(resources, files, storage).open_preview(
        current_user, resource_id, file_id
    )
    attachment = preview.attachment
    return StreamingResponse(
        stream_chunks(preview.stream),
        media_type="application/pdf",
        headers={
            "Content-Disposition": content_disposition(
                attachment.original_filename,
                attachment.extension,
                disposition="inline",
            ),
            "Content-Length": str(attachment.file_size),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete(
    "/{resource_id}/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_resource_file(
    resource_id: int,
    file_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    current_user: Annotated[User, Depends(attachment_manager)],
) -> Response:
    get_service(resources, files, storage).delete(current_user, resource_id, file_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
