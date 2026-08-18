from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.user import User
from app.repositories.download_history import DownloadHistoryRepository
from app.schemas.download_history import DownloadHistoryQuery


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
                user=user,
                resource=resource,
                file=attachment,
            )
        )

    def list_mine(
        self, user: User, query: DownloadHistoryQuery
    ) -> tuple[list[DownloadHistory], int]:
        return self.history.list_for_user(user.id, query)
