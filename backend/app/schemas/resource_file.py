from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ResourceFileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    original_filename: str
    mime_type: str
    extension: str
    file_size: int
    created_at: datetime


class ResourceFilePolicy(BaseModel):
    allowed_extensions: list[str]
    max_upload_size_bytes: int
    max_upload_size_mb: int
