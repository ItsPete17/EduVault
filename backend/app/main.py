from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    DownloadHistoryPersistenceError,
    EngagementPersistenceError,
    FileTooLargeError,
    FileValidationError,
    ForbiddenError,
    NotFoundError,
    ResourceFilePersistenceError,
    ReviewPersistenceError,
    ReviewValidationError,
    StorageOperationError,
)
from app.services.storage import LocalStorageService


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Prepare local infrastructure without requiring a database connection."""
    LocalStorageService(settings.storage_path).ensure_storage_directory()
    yield


app = FastAPI(
    title=settings.app_name,
    description="REST API for the EduVault learning resource platform.",
    version="0.7.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.exception_handler(NotFoundError)
def handle_not_found(_: Request, exc: NotFoundError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content={"detail": str(exc)})


@app.exception_handler(ConflictError)
def handle_conflict(_: Request, exc: ConflictError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_409_CONFLICT, content={"detail": str(exc)})


@app.exception_handler(ForbiddenError)
def handle_forbidden(_: Request, exc: ForbiddenError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_403_FORBIDDEN, content={"detail": str(exc)})


@app.exception_handler(FileTooLargeError)
def handle_file_too_large(_: Request, exc: FileTooLargeError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
        content={"detail": str(exc)},
    )


@app.exception_handler(FileValidationError)
def handle_file_validation(_: Request, exc: FileValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": str(exc)},
    )


@app.exception_handler(StorageOperationError)
def handle_storage_error(_: Request, __: StorageOperationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Private storage could not complete the attachment operation."},
    )


@app.exception_handler(ResourceFilePersistenceError)
def handle_resource_file_persistence_error(
    _: Request, __: ResourceFilePersistenceError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "The attachment metadata operation could not complete safely."},
    )


@app.exception_handler(ReviewValidationError)
def handle_review_validation(_: Request, exc: ReviewValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": str(exc)},
    )


@app.exception_handler(ReviewPersistenceError)
def handle_review_persistence(_: Request, __: ReviewPersistenceError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "The review decision could not be saved safely."},
    )


@app.exception_handler(DownloadHistoryPersistenceError)
def handle_download_history_persistence(
    _: Request, __: DownloadHistoryPersistenceError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "The authorized download could not be recorded safely."},
    )


@app.exception_handler(EngagementPersistenceError)
def handle_engagement_persistence(
    _: Request, __: EngagementPersistenceError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "The engagement record could not be saved safely."},
    )


@app.get("/", include_in_schema=False)
def api_root() -> dict[str, str]:
    return {"message": "EduVault API", "docs": "/docs"}
