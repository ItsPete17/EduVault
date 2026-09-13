from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import logging
from typing import BinaryIO
from uuid import uuid4

from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import (
    ConflictError,
    FileTooLargeError,
    FileValidationError,
    ForbiddenError,
    NotFoundError,
    ResourceFilePersistenceError,
    StorageOperationError,
)
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.user import User
from app.repositories.resource import ResourceRepository
from app.repositories.resource_file import ResourceFileRepository
from app.services.file_validation import FileValidator, clean_original_filename, extension_for
from app.services.storage import StorageService
from app.services.resource_access import can_access_resource, require_course_resource_mutation


logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AttachmentDownload:
    resource: Resource
    attachment: ResourceFile
    stream: BinaryIO


class ResourceFileService:
    def __init__(
        self,
        resources: ResourceRepository,
        files: ResourceFileRepository,
        storage: StorageService,
        *,
        max_upload_size_bytes: int,
        max_upload_size_mb: int,
        validator: FileValidator | None = None,
    ) -> None:
        self.resources = resources
        self.files = files
        self.storage = storage
        self.max_upload_size_bytes = max_upload_size_bytes
        self.max_upload_size_mb = max_upload_size_mb
        self.validator = validator or FileValidator()

    def list_visible(self, resource_id: int, viewer: User | None) -> list[ResourceFile]:
        resource = self._get_resource(resource_id)
        self._require_list_access(resource, viewer)
        return self.files.list_for_resource(resource_id)

    def upload(
        self,
        user: User,
        resource_id: int,
        file_data: BinaryIO,
        filename: str | None,
        declared_mime: str | None,
    ) -> ResourceFile:
        resource = self._get_resource(resource_id, lock=True)
        self._require_mutation_access(resource, user, action="attach files to")

        original_filename = clean_original_filename(filename)
        extension = extension_for(original_filename)
        try:
            staged = self.storage.stage(file_data, self.max_upload_size_bytes)
        except FileTooLargeError as exc:
            raise FileTooLargeError(
                f"File exceeds the {self.max_upload_size_mb} MB upload limit."
            ) from exc

        destination_key: str | None = None
        try:
            with self.storage.open(staged.storage_key) as staged_stream:
                mime_type = self.validator.validate(staged_stream, extension, declared_mime)

            stored_filename = f"{uuid4().hex}.{extension}"
            destination_key = f"resources/{resource.id}/{stored_filename}"
            self.storage.promote(staged.storage_key, destination_key)
            self._mark_material_change(resource)
            attachment = ResourceFile(
                resource_id=resource.id,
                original_filename=original_filename,
                stored_filename=stored_filename,
                storage_path=destination_key,
                mime_type=mime_type,
                extension=extension,
                file_size=staged.size,
            )
            try:
                result = self.files.create(attachment, resource)
            except ResourceFilePersistenceError:
                self.storage.delete(destination_key)
                raise
            # SQL persistence owns indexing; in-memory repository doubles stay isolated.
            from sqlalchemy.orm import object_session
            db = object_session(result)
            if db is not None:
                from app.services.knowledge import KnowledgeService
                KnowledgeService(db, self.storage).index_after_upload(resource.id, result.id)
            return result
        finally:
            self.storage.delete(staged.storage_key)

    def open_download(
        self, user: User, resource_id: int, file_id: int
    ) -> AttachmentDownload:
        return self._open_authorized(user, resource_id, file_id, preview=False)

    def open_preview(
        self, user: User, resource_id: int, file_id: int
    ) -> AttachmentDownload:
        return self._open_authorized(user, resource_id, file_id, preview=True)

    def _open_authorized(
        self, user: User, resource_id: int, file_id: int, *, preview: bool
    ) -> AttachmentDownload:
        resource = self._get_resource(resource_id)
        self._require_download_access(resource, user)
        attachment = self._get_attachment(resource_id, file_id)
        if preview and not (
            attachment.extension == "pdf" and attachment.mime_type == "application/pdf"
        ):
            raise FileValidationError("This PDF is not available for preview.")
        try:
            stream = self.storage.open(attachment.storage_path)
        except FileNotFoundError as exc:
            logger.warning(
                "ResourceFile %s for resource %s points to missing private object %s",
                attachment.id,
                resource_id,
                attachment.storage_path,
            )
            raise NotFoundError("Attachment file is unavailable.") from exc
        return AttachmentDownload(resource=resource, attachment=attachment, stream=stream)

    def delete(self, user: User, resource_id: int, file_id: int) -> None:
        resource = self._get_resource(resource_id, lock=True)
        self._require_mutation_access(resource, user, action="delete files from")
        attachment = self._get_attachment(resource_id, file_id)

        quarantined_key = self.storage.quarantine(attachment.storage_path)
        if quarantined_key is None:
            logger.warning(
                "Deleting ResourceFile %s after its private object went missing: %s",
                attachment.id,
                attachment.storage_path,
            )

        try:
            self._mark_material_change(resource)
            self.files.delete(attachment, resource)
        except Exception:
            if quarantined_key is not None:
                self.storage.restore(quarantined_key, attachment.storage_path)
            raise

        if quarantined_key is not None:
            try:
                self.storage.delete(quarantined_key)
            except StorageOperationError:
                logger.exception(
                    "Attachment metadata was deleted but quarantined object cleanup failed: %s",
                    quarantined_key,
                )

    def _get_resource(self, resource_id: int, *, lock=False) -> Resource:
        resource = self.resources.get_by_id(resource_id, lock=lock)
        if resource is None:
            raise NotFoundError("Resource not found")
        return resource

    def _get_attachment(self, resource_id: int, file_id: int) -> ResourceFile:
        attachment = self.files.get_for_resource(resource_id, file_id)
        if attachment is None:
            raise NotFoundError("Attachment not found.")
        return attachment

    @staticmethod
    def _require_list_access(resource: Resource, viewer: User | None) -> None:
        if can_access_resource(resource, viewer):
            return
        raise NotFoundError("Resource not found")

    @staticmethod
    def _require_download_access(resource: Resource, user: User) -> None:
        if can_access_resource(resource, user) and (
            resource.status != ResourceStatus.ARCHIVED or user.role == UserRole.ADMIN
        ):
            return
        raise NotFoundError("Attachment not found.")

    @staticmethod
    def _require_mutation_access(resource: Resource, user: User, *, action: str) -> None:
        require_course_resource_mutation(resource, user)
        if resource.status == ResourceStatus.ARCHIVED:
            raise ConflictError("This resource is archived and cannot be modified.")
        if user.role == UserRole.ADMIN:
            return
        if user.role != UserRole.LECTURER or resource.uploader_id != user.id:
            raise ForbiddenError(f"You do not have permission to {action} this resource.")

    @staticmethod
    def _mark_material_change(resource: Resource) -> None:
        if resource.status in {ResourceStatus.APPROVED, ResourceStatus.REJECTED}:
            resource.status = ResourceStatus.PENDING
        resource.approved_by = None
        resource.approved_at = None
        resource.rejection_reason = None
        resource.updated_at = datetime.now(timezone.utc)
