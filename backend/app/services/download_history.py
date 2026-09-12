from app.models.download_history import DownloadHistory
from app.core.enums import ResourceStatus
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.user import User
from app.repositories.download_history import DownloadHistoryRepository
from app.services.resource_access import accessible_resource_ids
from app.schemas.download_history import (
    DownloadHistoryQuery, DownloadHistoryRead, DownloadSnapshot,
    DownloadResourceSummary, DownloadFileSummary,
)


class DownloadHistoryService:
    def __init__(self, history: DownloadHistoryRepository) -> None:
        self.history = history

    def record_transfer(
        self, user: User, resource: Resource, attachment: ResourceFile
    ) -> DownloadHistory:
        return self.history.create(
            DownloadHistory(
                user_id=user.id,
                resource_id=resource.id,
                resource_file_id=attachment.id,
                resource_title_snapshot=resource.title,
                category_name_snapshot=resource.category.name,
                subject_name_snapshot=resource.subject.name,
                subject_code_snapshot=resource.subject.code,
                original_filename_snapshot=attachment.original_filename,
                extension_snapshot=attachment.extension,
                file_size_snapshot=attachment.file_size,
                user=user,
                resource=resource,
                file=attachment,
            )
        )

    def list_mine(
        self, user: User, query: DownloadHistoryQuery
    ) -> tuple[list[DownloadHistoryRead], int]:
        rows, total = self.history.list_for_user(user.id, query)
        accessible = accessible_resource_ids((row.resource for row in rows), user, approved_only=True)
        items = []
        for row in rows:
            # Approval and current audience access are both required.
            available = row.resource_id in accessible
            snapshot = None
            if row.resource_title_snapshot is not None:
                snapshot = DownloadSnapshot(
                    resource_title=row.resource_title_snapshot,
                    category_name=row.category_name_snapshot,
                    subject_name=row.subject_name_snapshot,
                    subject_code=row.subject_code_snapshot,
                    original_filename=row.original_filename_snapshot,
                    extension=row.extension_snapshot,
                    file_size=row.file_size_snapshot,
                )
            items.append(DownloadHistoryRead(
                id=row.id, downloaded_at=row.downloaded_at, available=available,
                snapshot=snapshot,
                resource=DownloadResourceSummary.model_validate(row.resource) if available else None,
                file=DownloadFileSummary.model_validate(row.file) if available and row.file else None,
            ))
        return items, total
