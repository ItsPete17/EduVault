from datetime import datetime
from typing import Literal
from pydantic import BaseModel
from app.schemas.course import PageQuery


class StudentEngagementQuery(PageQuery):
    status: Literal["viewed", "not_viewed", "downloaded", "not_downloaded"] | None = None


class ResourceEngagementRead(BaseModel):
    resource_id: int
    title: str
    active_students: int
    total_views: int
    unique_student_viewers: int
    not_viewed: int
    total_downloads: int
    unique_student_downloaders: int
    not_downloaded: int


class StudentEngagementRead(BaseModel):
    user_id: int
    full_name: str
    email: str
    view_count: int
    download_count: int
    last_viewed_at: datetime | None
    last_downloaded_at: datetime | None
