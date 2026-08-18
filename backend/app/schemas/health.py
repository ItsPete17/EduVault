from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    service: str


class ReadinessChecks(BaseModel):
    database: Literal["ok", "unavailable"]
    storage: Literal["ok", "unavailable"]


class ReadinessResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    service: str
    checks: ReadinessChecks
