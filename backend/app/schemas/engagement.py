from datetime import datetime
from math import ceil

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import EngagementSort, ResourceStatus
from app.schemas.catalog import CategorySummary, SubjectSummary
from app.schemas.resource import UploaderSummary


class EngagementQuery(BaseModel):
    search: str | None = Field(default=None, max_length=200)
    page: int = Field(default=1, ge=1)
    size: int = Field(default=20, ge=1, le=100)
    sort: EngagementSort = EngagementSort.NEWEST

    @field_validator("search")
    @classmethod
    def clean_search(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class EngagementResourceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: ResourceStatus
    visibility: str = "public"

    @field_validator("visibility", mode="before")
    @classmethod
    def existing_public(cls, value):
        return value or "public"
    category: CategorySummary
    subject: SubjectSummary
    uploader: UploaderSummary
    created_at: datetime
    updated_at: datetime


class SavedResourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    saved_at: datetime = Field(validation_alias="created_at")
    resource: EngagementResourceSummary


class SavedResourcePage(BaseModel):
    items: list[SavedResourceRead]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(
        cls, items: list[object], *, page: int, size: int, total: int
    ) -> "SavedResourcePage":
        return cls(
            items=[SavedResourceRead.model_validate(item) for item in items],
            page=page,
            size=size,
            total=total,
            pages=ceil(total / size) if total else 0,
        )


class SavedResourceStatus(BaseModel):
    resource_ids: list[int]


class ViewRecordRead(BaseModel):
    recorded: bool
    viewed_at: datetime


class ViewHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    viewed_at: datetime
    available: bool
    resource: EngagementResourceSummary | None


class ViewHistoryPage(BaseModel):
    items: list[ViewHistoryRead]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(
        cls, items: list[object], *, page: int, size: int, total: int
    ) -> "ViewHistoryPage":
        return cls(
            items=[ViewHistoryRead.model_validate(item) for item in items],
            page=page,
            size=size,
            total=total,
            pages=ceil(total / size) if total else 0,
        )
