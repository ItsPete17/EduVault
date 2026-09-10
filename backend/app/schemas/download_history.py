from datetime import datetime
from math import ceil

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import DownloadHistorySort, ResourceStatus
from app.schemas.catalog import CategorySummary, SubjectSummary


class DownloadHistoryQuery(BaseModel):
    search: str | None = Field(default=None, max_length=200)
    page: int = Field(default=1, ge=1)
    size: int = Field(default=20, ge=1, le=100)
    sort: DownloadHistorySort = DownloadHistorySort.NEWEST

    @field_validator("search")
    @classmethod
    def clean_search(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DownloadResourceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    status: ResourceStatus
    category: CategorySummary
    subject: SubjectSummary


class DownloadFileSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    original_filename: str
    extension: str
    file_size: int


class DownloadSnapshot(BaseModel):
    resource_title: str
    category_name: str | None
    subject_name: str | None
    subject_code: str | None
    original_filename: str | None
    extension: str | None
    file_size: int | None


class DownloadHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    downloaded_at: datetime
    available: bool
    snapshot: DownloadSnapshot | None
    resource: DownloadResourceSummary | None
    file: DownloadFileSummary | None


class DownloadHistoryPage(BaseModel):
    items: list[DownloadHistoryRead]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(
        cls, items: list[object], *, page: int, size: int, total: int
    ) -> "DownloadHistoryPage":
        return cls(
            items=[DownloadHistoryRead.model_validate(item) for item in items],
            page=page,
            size=size,
            total=total,
            pages=ceil(total / size) if total else 0,
        )
