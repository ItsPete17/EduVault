from datetime import datetime
from math import ceil

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import ResourceSort, ResourceStatus, ReviewDecision
from app.schemas.catalog import CategorySummary, SubjectSummary
from app.schemas.resource import UploaderSummary


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: ReviewDecision
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        return cleaned or None


class ReviewerSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str


class ResourceReviewRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    decision: ReviewDecision
    reason: str | None
    reviewer: ReviewerSummary
    created_at: datetime


class ReviewQueueQuery(BaseModel):
    search: str | None = Field(default=None, max_length=200)
    category_id: int | None = Field(default=None, gt=0)
    subject_id: int | None = Field(default=None, gt=0)
    uploader_id: int | None = Field(default=None, gt=0)
    page: int = Field(default=1, ge=1)
    size: int = Field(default=12, ge=1, le=100)
    sort: ResourceSort = ResourceSort.NEWEST

    @field_validator("search")
    @classmethod
    def clean_search(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ReviewQueueItem(BaseModel):
    id: int
    title: str
    description: str | None
    status: ResourceStatus
    category: CategorySummary
    subject: SubjectSummary
    uploader: UploaderSummary
    attachment_count: int
    created_at: datetime
    updated_at: datetime


class ReviewQueuePage(BaseModel):
    items: list[ReviewQueueItem]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(
        cls, items: list[ReviewQueueItem], *, page: int, size: int, total: int
    ) -> "ReviewQueuePage":
        return cls(
            items=items,
            page=page,
            size=size,
            total=total,
            pages=ceil(total / size) if total else 0,
        )


class ResourceStatsRead(BaseModel):
    pending: int
    approved: int
    rejected: int
    archived: int
    total: int
