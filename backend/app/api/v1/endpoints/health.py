import logging
from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import get_storage_service
from app.db.session import get_db
from app.schemas.health import HealthResponse, ReadinessChecks, ReadinessResponse
from app.services.storage import StorageService

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/health", response_model=HealthResponse, summary="Check API availability")
def health_check() -> HealthResponse:
    return HealthResponse(status="ok", service="EduVault API")


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadinessResponse}},
    summary="Check database and private-storage readiness",
)
def readiness_check(
    db: Annotated[Session, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> ReadinessResponse | JSONResponse:
    database_ready = True
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        database_ready = False
        logger.warning(
            "Readiness database check failed",
            extra={"event": "readiness_failed", "scope": "database"},
        )

    storage_ready = storage.is_ready()
    if not storage_ready:
        logger.warning(
            "Readiness private-storage check failed",
            extra={"event": "readiness_failed", "scope": "storage"},
        )

    result = ReadinessResponse(
        status="ready" if database_ready and storage_ready else "not_ready",
        service="EduVault API",
        checks=ReadinessChecks(
            database="ok" if database_ready else "unavailable",
            storage="ok" if storage_ready else "unavailable",
        ),
    )
    if result.status == "not_ready":
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=result.model_dump(),
        )
    return result
