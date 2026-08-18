from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.enums import ResourceStatus, UserRole
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_view_history import ResourceViewHistory
from app.models.saved_resource import SavedResource
from app.models.user import User


@dataclass(frozen=True)
class RankedResource:
    id: int
    title: str
    status: ResourceStatus
    count: int


@dataclass(frozen=True)
class PersonalMetrics:
    saved_resources: int
    total_downloads: int
    downloads_this_month: int
    total_views: int
    views_this_month: int


@dataclass(frozen=True)
class ResourceEngagementMetrics:
    status_counts: dict[ResourceStatus, int]
    total_downloads: int
    downloads_this_month: int
    total_views: int
    views_this_month: int
    top_downloaded: list[RankedResource]
    top_viewed: list[RankedResource]


class AnalyticsRepository(Protocol):
    def personal(self, user_id: int, month_start: datetime) -> PersonalMetrics: ...
    def resource_engagement(
        self,
        month_start: datetime,
        *,
        uploader_id: int | None = None,
        approved_top_only: bool = False,
    ) -> ResourceEngagementMetrics: ...
    def account_counts(self) -> dict[UserRole, int]: ...


class SQLAlchemyAnalyticsRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def personal(self, user_id: int, month_start: datetime) -> PersonalMetrics:
        saved_resources = self.db.scalar(
            select(func.count(SavedResource.id))
            .join(SavedResource.resource)
            .where(
                SavedResource.user_id == user_id,
                Resource.status == ResourceStatus.APPROVED,
            )
        ) or 0
        total_downloads = self.db.scalar(
            select(func.count(DownloadHistory.id)).where(
                DownloadHistory.user_id == user_id
            )
        ) or 0
        downloads_this_month = self.db.scalar(
            select(func.count(DownloadHistory.id)).where(
                DownloadHistory.user_id == user_id,
                DownloadHistory.downloaded_at >= month_start,
            )
        ) or 0
        total_views = self.db.scalar(
            select(func.count(ResourceViewHistory.id)).where(
                ResourceViewHistory.user_id == user_id
            )
        ) or 0
        views_this_month = self.db.scalar(
            select(func.count(ResourceViewHistory.id)).where(
                ResourceViewHistory.user_id == user_id,
                ResourceViewHistory.viewed_at >= month_start,
            )
        ) or 0
        return PersonalMetrics(
            saved_resources=int(saved_resources),
            total_downloads=int(total_downloads),
            downloads_this_month=int(downloads_this_month),
            total_views=int(total_views),
            views_this_month=int(views_this_month),
        )

    @staticmethod
    def _resource_conditions(uploader_id: int | None) -> list[object]:
        return [Resource.uploader_id == uploader_id] if uploader_id is not None else []

    def _top_resources(
        self,
        event_model: type[DownloadHistory] | type[ResourceViewHistory],
        *,
        uploader_id: int | None,
        approved_only: bool,
    ) -> list[RankedResource]:
        conditions = self._resource_conditions(uploader_id)
        if approved_only:
            conditions.append(Resource.status == ResourceStatus.APPROVED)
        count = func.count(event_model.id).label("engagement_count")
        rows = self.db.execute(
            select(Resource.id, Resource.title, Resource.status, count)
            .join(event_model, event_model.resource_id == Resource.id)
            .where(*conditions)
            .group_by(Resource.id, Resource.title, Resource.status)
            .order_by(count.desc(), func.lower(Resource.title).asc(), Resource.id.asc())
            .limit(5)
        ).all()
        return [
            RankedResource(id=row.id, title=row.title, status=row.status, count=int(row.engagement_count))
            for row in rows
        ]

    def resource_engagement(
        self,
        month_start: datetime,
        *,
        uploader_id: int | None = None,
        approved_top_only: bool = False,
    ) -> ResourceEngagementMetrics:
        resource_conditions = self._resource_conditions(uploader_id)
        status_rows = self.db.execute(
            select(Resource.status, func.count(Resource.id))
            .where(*resource_conditions)
            .group_by(Resource.status)
        ).all()
        status_counts = {status: 0 for status in ResourceStatus}
        for status, count in status_rows:
            status_counts[status] = int(count)

        download_conditions = self._resource_conditions(uploader_id)
        total_downloads = int(
            self.db.scalar(
                select(func.count(DownloadHistory.id))
                .join(Resource, Resource.id == DownloadHistory.resource_id)
                .where(*download_conditions)
            )
            or 0
        )
        downloads_this_month = int(
            self.db.scalar(
                select(func.count(DownloadHistory.id))
                .join(Resource, Resource.id == DownloadHistory.resource_id)
                .where(
                    *download_conditions,
                    DownloadHistory.downloaded_at >= month_start,
                )
            )
            or 0
        )
        view_conditions = self._resource_conditions(uploader_id)
        total_views = int(
            self.db.scalar(
                select(func.count(ResourceViewHistory.id))
                .join(Resource, Resource.id == ResourceViewHistory.resource_id)
                .where(*view_conditions)
            )
            or 0
        )
        views_this_month = int(
            self.db.scalar(
                select(func.count(ResourceViewHistory.id))
                .join(Resource, Resource.id == ResourceViewHistory.resource_id)
                .where(
                    *view_conditions,
                    ResourceViewHistory.viewed_at >= month_start,
                )
            )
            or 0
        )
        return ResourceEngagementMetrics(
            status_counts=status_counts,
            total_downloads=total_downloads,
            downloads_this_month=downloads_this_month,
            total_views=total_views,
            views_this_month=views_this_month,
            top_downloaded=self._top_resources(
                DownloadHistory,
                uploader_id=uploader_id,
                approved_only=approved_top_only,
            ),
            top_viewed=self._top_resources(
                ResourceViewHistory,
                uploader_id=uploader_id,
                approved_only=approved_top_only,
            ),
        )

    def account_counts(self) -> dict[UserRole, int]:
        rows = self.db.execute(
            select(User.role, func.count(User.id)).group_by(User.role)
        ).all()
        counts = {role: 0 for role in UserRole}
        for role, count in rows:
            counts[role] = int(count)
        return counts
