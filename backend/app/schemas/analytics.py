from pydantic import BaseModel, ConfigDict

from app.core.enums import ResourceStatus


class ResourceStatusCounts(BaseModel):
    pending: int
    approved: int
    rejected: int
    archived: int
    total: int


class AccountRoleCounts(BaseModel):
    student: int
    lecturer: int
    admin: int
    total: int


class RankedResourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    status: ResourceStatus
    count: int


class PersonalAnalyticsRead(BaseModel):
    saved_resources: int
    total_downloads: int
    downloads_this_month: int
    total_views: int
    views_this_month: int


class LecturerAnalyticsRead(BaseModel):
    resources: ResourceStatusCounts
    total_downloads: int
    downloads_this_month: int
    total_views: int
    views_this_month: int
    top_downloaded: list[RankedResourceRead]
    top_viewed: list[RankedResourceRead]


class AdminAnalyticsRead(LecturerAnalyticsRead):
    accounts: AccountRoleCounts
