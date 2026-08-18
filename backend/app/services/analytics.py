from datetime import datetime, timezone

from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import ForbiddenError
from app.models.user import User
from app.repositories.analytics import AnalyticsRepository, ResourceEngagementMetrics
from app.schemas.analytics import (
    AccountRoleCounts,
    AdminAnalyticsRead,
    LecturerAnalyticsRead,
    PersonalAnalyticsRead,
    ResourceStatusCounts,
)


def utc_month_start(now: datetime | None = None) -> datetime:
    current = now or datetime.now(timezone.utc)
    return datetime(current.year, current.month, 1, tzinfo=timezone.utc)


def status_counts(values: dict[ResourceStatus, int]) -> ResourceStatusCounts:
    return ResourceStatusCounts(
        pending=values[ResourceStatus.PENDING],
        approved=values[ResourceStatus.APPROVED],
        rejected=values[ResourceStatus.REJECTED],
        archived=values[ResourceStatus.ARCHIVED],
        total=sum(values.values()),
    )


def lecturer_response(metrics: ResourceEngagementMetrics) -> LecturerAnalyticsRead:
    return LecturerAnalyticsRead(
        resources=status_counts(metrics.status_counts),
        total_downloads=metrics.total_downloads,
        downloads_this_month=metrics.downloads_this_month,
        total_views=metrics.total_views,
        views_this_month=metrics.views_this_month,
        top_downloaded=metrics.top_downloaded,
        top_viewed=metrics.top_viewed,
    )


class AnalyticsService:
    def __init__(self, analytics: AnalyticsRepository) -> None:
        self.analytics = analytics

    def personal(
        self, user: User, *, now: datetime | None = None
    ) -> PersonalAnalyticsRead:
        return PersonalAnalyticsRead.model_validate(
            self.analytics.personal(user.id, utc_month_start(now)),
            from_attributes=True,
        )

    def lecturer(
        self, user: User, *, now: datetime | None = None
    ) -> LecturerAnalyticsRead:
        if user.role != UserRole.LECTURER:
            raise ForbiddenError("Lecturer analytics are limited to lecturers.")
        return lecturer_response(
            self.analytics.resource_engagement(
                utc_month_start(now),
                uploader_id=user.id,
            )
        )

    def admin(
        self, user: User, *, now: datetime | None = None
    ) -> AdminAnalyticsRead:
        if user.role != UserRole.ADMIN:
            raise ForbiddenError("Administrator analytics are limited to administrators.")
        metrics = self.analytics.resource_engagement(
            utc_month_start(now),
            approved_top_only=True,
        )
        accounts = self.analytics.account_counts()
        base = lecturer_response(metrics)
        return AdminAnalyticsRead(
            **base.model_dump(),
            accounts=AccountRoleCounts(
                student=accounts[UserRole.STUDENT],
                lecturer=accounts[UserRole.LECTURER],
                admin=accounts[UserRole.ADMIN],
                total=sum(accounts.values()),
            ),
        )
