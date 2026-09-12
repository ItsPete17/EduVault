from datetime import datetime
from math import ceil
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.enums import ResourceSort, ResourceStatus
from app.schemas.catalog import CategorySummary, SubjectSummary


def _clean_title(value: str) -> str:
    return " ".join(value.split())


def _clean_description(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class ResourceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=3, max_length=220)
    description: str | None = Field(default=None, max_length=5000)
    category_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    visibility: Literal["public", "course"] = "public"
    course_ids: list[Annotated[int, Field(gt=0)]] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def audience(self):
        if (self.visibility == "course") != bool(self.course_ids):
            raise ValueError("Course-only resources require course associations; public resources do not")
        return self

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = _clean_title(value)
        if len(cleaned) < 3:
            raise ValueError("Title must contain at least 3 characters")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_description(value)


class ResourceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=220)
    description: str | None = Field(default=None, max_length=5000)
    category_id: int | None = Field(default=None, gt=0)
    subject_id: int | None = Field(default=None, gt=0)
    visibility: Literal["public", "course"] | None = None
    course_ids: list[Annotated[int, Field(gt=0)]] | None = Field(default=None, max_length=50)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _clean_title(value)
        if len(cleaned) < 3:
            raise ValueError("Title must contain at least 3 characters")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_description(value)

    @model_validator(mode="after")
    def require_change(self) -> "ResourceUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        for field_name in ("title", "category_id", "subject_id", "visibility", "course_ids"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class UploaderSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str


class ResourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: ResourceStatus
    visibility: Literal["public", "course"] = "public"
    rejection_reason: str | None
    category: CategorySummary
    subject: SubjectSummary
    uploader: UploaderSummary
    created_at: datetime
    updated_at: datetime


class ResourcePage(BaseModel):
    items: list[ResourceRead]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(
        cls, items: list[object], *, page: int, size: int, total: int
    ) -> "ResourcePage":
        return cls(
            items=[ResourceRead.model_validate(item) for item in items],
            page=page,
            size=size,
            total=total,
            pages=ceil(total / size) if total else 0,
        )


class ResourceListQuery(BaseModel):
    course_id: int | None = Field(default=None, gt=0)
    visibility: Literal["public", "course"] | None = None
    search: str | None = Field(default=None, max_length=200)
    category_id: int | None = Field(default=None, gt=0)
    subject_id: int | None = Field(default=None, gt=0)
    status: ResourceStatus | None = None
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
