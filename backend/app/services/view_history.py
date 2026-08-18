from datetime import datetime, timedelta, timezone

from app.models.resource_view_history import ResourceViewHistory
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.repositories.resource import ResourceRepository
from app.repositories.view_history import ViewHistoryEntry, ViewHistoryRepository
from app.schemas.engagement import EngagementQuery
from app.services.resource import ResourceService


VIEW_SUPPRESSION_SECONDS = 60


class ViewHistoryService:
    def __init__(
        self,
        views: ViewHistoryRepository,
        resources: ResourceRepository,
        catalog: CatalogRepository,
    ) -> None:
        self.views = views
        self.resources = resources
        self.catalog = catalog

    def record(
        self,
        user: User,
        resource_id: int,
        *,
        now: datetime | None = None,
    ) -> tuple[ResourceViewHistory, bool]:
        resource = ResourceService(self.resources, self.catalog).get_visible(
            resource_id, user
        )
        viewed_at = now or datetime.now(timezone.utc)
        return self.views.record_if_not_recent(
            ResourceViewHistory(
                user_id=user.id,
                resource_id=resource.id,
                viewed_at=viewed_at,
            ),
            viewed_at - timedelta(seconds=VIEW_SUPPRESSION_SECONDS),
        )

    def list_mine(
        self, user: User, query: EngagementQuery
    ) -> tuple[list[ViewHistoryEntry], int]:
        return self.views.list_for_user(user, query)
