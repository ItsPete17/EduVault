from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import ResourceStatus


class ResourceCreate(BaseModel):
    title: str = Field(min_length=3, max_length=220)
    description: str | None = Field(default=None, max_length=5000)
    category_id: int
    subject_id: int


class ResourceRead(ResourceCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    uploader_id: int
    status: ResourceStatus
    created_at: datetime
    updated_at: datetime

