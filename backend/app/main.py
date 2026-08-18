from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.error_handlers import register_exception_handlers
from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging import configure_application_logging
from app.middleware.security import SecurityMiddleware
from app.services.storage import LocalStorageService


configure_application_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Validate local infrastructure without making startup depend on database uptime."""
    storage = LocalStorageService(settings.storage_path)
    storage.ensure_storage_directory()
    logger.info(
        "EduVault application started",
        extra={"event": "application_startup"},
    )
    try:
        yield
    finally:
        logger.info(
            "EduVault application stopped",
            extra={"event": "application_shutdown"},
        )


app = FastAPI(
    title=settings.app_name,
    description="REST API for the EduVault learning resource platform.",
    version="0.8.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)
app.add_middleware(SecurityMiddleware)

register_exception_handlers(app)
app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.get("/", include_in_schema=False)
def api_root() -> dict[str, str]:
    return {"message": "EduVault API", "docs": "/docs"}
