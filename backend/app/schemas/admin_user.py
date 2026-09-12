from math import ceil
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator

from app.core.enums import UserRole
from app.schemas.user import UserRead


class AdminUserQuery(BaseModel):
    search: str | None = Field(default=None, max_length=200)
    role: UserRole | None = None
    is_active: bool | None = None
    page: int = Field(default=1, ge=1)
    size: int = Field(default=20, ge=1, le=100)
    sort: Literal["newest", "name"] = "newest"

    @field_validator("search")
    @classmethod
    def clean_search(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None


class AdminUserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["student", "lecturer"] | None = None
    is_active: StrictBool | None = None

    @model_validator(mode="after")
    def require_changes(self) -> "AdminUserUpdate":
        if not self.model_fields_set or any(getattr(self, name) is None for name in self.model_fields_set):
            raise ValueError("Provide role or is_active with a non-null value")
        return self


class AdminUserRead(UserRead):
    owned_resource_count: int
    has_password: bool
    google_connected: bool | None = None
    active_session_count: int | None = None


class AdminUserPage(BaseModel):
    items: list[AdminUserRead]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(cls, items: list[AdminUserRead], query: AdminUserQuery, total: int) -> "AdminUserPage":
        return cls(items=items, page=query.page, size=query.size, total=total,
                   pages=ceil(total / query.size) if total else 0)
