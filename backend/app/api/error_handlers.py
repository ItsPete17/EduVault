import logging

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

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
from app.core.request_context import get_request_id


logger = logging.getLogger(__name__)


def _json(status_code: int, detail: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": detail})


def _log_exception(message: str, exc: Exception, *, event: str, path: str) -> None:
    logger.error(
        message,
        exc_info=(type(exc), exc, exc.__traceback__),
        extra={"event": event, "path": path},
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    def handle_validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Pydantic's default input/context fields can echo passwords or tokens.
        return JSONResponse(status_code=422, content={"detail": [
            {"loc": error["loc"], "msg": error["msg"], "type": error["type"]}
            for error in exc.errors()
        ]})
    @app.exception_handler(NotFoundError)
    def handle_not_found(_: Request, exc: NotFoundError) -> JSONResponse:
        return _json(status.HTTP_404_NOT_FOUND, str(exc))

    @app.exception_handler(ConflictError)
    def handle_conflict(_: Request, exc: ConflictError) -> JSONResponse:
        return _json(status.HTTP_409_CONFLICT, str(exc))

    @app.exception_handler(ForbiddenError)
    def handle_forbidden(request: Request, exc: ForbiddenError) -> JSONResponse:
        logger.warning(
            "Backend authorization rejected an action",
            extra={"event": "authorization_rejected", "path": request.url.path},
        )
        return _json(status.HTTP_403_FORBIDDEN, str(exc))

    @app.exception_handler(FileTooLargeError)
    def handle_file_too_large(request: Request, exc: FileTooLargeError) -> JSONResponse:
        logger.warning(
            "Attachment exceeded the configured upload limit",
            extra={"event": "upload_rejected", "path": request.url.path},
        )
        return _json(status.HTTP_413_CONTENT_TOO_LARGE, str(exc))

    @app.exception_handler(FileValidationError)
    def handle_file_validation(request: Request, exc: FileValidationError) -> JSONResponse:
        logger.warning(
            "Attachment validation rejected uploaded content",
            extra={"event": "upload_rejected", "path": request.url.path},
        )
        return _json(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc))

    @app.exception_handler(StorageOperationError)
    def handle_storage_error(request: Request, exc: StorageOperationError) -> JSONResponse:
        _log_exception(
            "Private storage operation failed",
            exc,
            event="storage_failure",
            path=request.url.path,
        )
        return _json(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Private storage could not complete the attachment operation.",
        )

    @app.exception_handler(ResourceFilePersistenceError)
    def handle_resource_file_persistence_error(
        request: Request, exc: ResourceFilePersistenceError
    ) -> JSONResponse:
        _log_exception(
            "Attachment metadata persistence failed",
            exc,
            event="attachment_persistence_failure",
            path=request.url.path,
        )
        return _json(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "The attachment metadata operation could not complete safely.",
        )

    @app.exception_handler(ReviewValidationError)
    def handle_review_validation(_: Request, exc: ReviewValidationError) -> JSONResponse:
        return _json(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc))

    @app.exception_handler(ReviewPersistenceError)
    def handle_review_persistence(request: Request, exc: ReviewPersistenceError) -> JSONResponse:
        _log_exception(
            "Review persistence failed",
            exc,
            event="review_persistence_failure",
            path=request.url.path,
        )
        return _json(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "The review decision could not be saved safely.",
        )

    @app.exception_handler(DownloadHistoryPersistenceError)
    def handle_download_history_persistence(
        request: Request, exc: DownloadHistoryPersistenceError
    ) -> JSONResponse:
        _log_exception(
            "Download history persistence failed",
            exc,
            event="download_history_persistence_failure",
            path=request.url.path,
        )
        return _json(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "The authorized download could not be recorded safely.",
        )

    @app.exception_handler(EngagementPersistenceError)
    def handle_engagement_persistence(
        request: Request, exc: EngagementPersistenceError
    ) -> JSONResponse:
        _log_exception(
            "Engagement persistence failed",
            exc,
            event="engagement_persistence_failure",
            path=request.url.path,
        )
        return _json(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "The engagement record could not be saved safely.",
        )

    @app.exception_handler(Exception)
    def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        _log_exception(
            "Unhandled application exception",
            exc,
            event="unhandled_exception",
            path=request.url.path,
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": "An unexpected server error occurred.",
                "request_id": get_request_id(),
            },
        )
