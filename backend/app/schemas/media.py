from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class MediaProgressInput(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    position_seconds: float = Field(ge=0, le=86400)
    duration_seconds: float | None = Field(default=None, gt=0, le=86400)
    ended: bool = False


class MediaProgressRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    last_position_seconds: float
    max_position_seconds: float
    duration_seconds: float | None
    first_started_at: datetime
    last_watched_at: datetime
    completed_at: datetime | None
