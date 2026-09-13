from datetime import datetime, timezone
import json
import logging
import sys
import traceback

from app.core.config import settings
from app.core.request_context import get_request_id


_EXTRA_FIELDS = (
    "event",
    "path",
    "scope",
    "user_id",
    "resource_id",
    "file_id",
    "decision",
    "provider",
    "duration_ms",
    "category",
    "chunk_count",
)


class JsonLogFormatter(logging.Formatter):
    """Small structured formatter for application-owned logs."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": get_request_id(),
        }
        for field in _EXTRA_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload["exception_type"] = record.exc_info[0].__name__
            # Exception strings and chained SQL/HTTP errors can contain bound
            # passwords, tokens, client secrets, or private data. Keep locations
            # for diagnosis without messages, source lines, locals or SQL params.
            payload["exception_frames"] = [
                {"file": frame.filename, "line": frame.lineno, "function": frame.name}
                for frame in traceback.extract_tb(record.exc_info[2])
            ]
        return json.dumps(payload, ensure_ascii=False, default=str)


def configure_application_logging() -> None:
    logger = logging.getLogger("app")
    if any(getattr(handler, "_eduvault_handler", False) for handler in logger.handlers):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonLogFormatter())
    handler._eduvault_handler = True  # type: ignore[attr-defined]
    logger.addHandler(handler)
    logger.setLevel(settings.log_level)
    logger.propagate = False
