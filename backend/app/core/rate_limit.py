from collections import defaultdict, deque
from math import ceil
import logging
from threading import Lock
import time

from fastapi import HTTPException, Request, status

from app.core.config import settings


logger = logging.getLogger(__name__)


class InMemoryRateLimiter:
    """Process-local sliding-window limiter for a single EduVault instance."""

    def __init__(self) -> None:
        self._events: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def retry_after(
        self,
        scope: str,
        identifier: str,
        *,
        requests: int,
        window_seconds: int,
        now: float | None = None,
    ) -> int | None:
        current = time.monotonic() if now is None else now
        cutoff = current - window_seconds
        key = (scope, identifier)
        with self._lock:
            events = self._events[key]
            while events and events[0] <= cutoff:
                events.popleft()
            if len(events) >= requests:
                return max(1, ceil(window_seconds - (current - events[0])))
            events.append(current)
            return None

    def clear(self) -> None:
        with self._lock:
            self._events.clear()


rate_limiter = InMemoryRateLimiter()


def _client_identifier(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _enforce(request: Request, *, scope: str, requests: int, window_seconds: int) -> None:
    if not settings.rate_limit_enabled:
        return
    retry_after = rate_limiter.retry_after(
        scope,
        _client_identifier(request),
        requests=requests,
        window_seconds=window_seconds,
    )
    if retry_after is None:
        return
    logger.warning(
        "Request rate limit exceeded",
        extra={"event": "rate_limit_exceeded", "scope": scope, "path": request.url.path},
    )
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many requests. Please try again later.",
        headers={"Retry-After": str(retry_after)},
    )


def enforce_auth_rate_limit(request: Request) -> None:
    action = request.url.path.rsplit("/", 1)[-1]
    _enforce(
        request,
        scope=f"auth:{action}",
        requests=settings.auth_rate_limit_requests,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


def enforce_upload_rate_limit(request: Request) -> None:
    _enforce(
        request,
        scope="resource-upload",
        requests=settings.upload_rate_limit_requests,
        window_seconds=settings.upload_rate_limit_window_seconds,
    )


def enforce_join_rate_limit(request: Request) -> None:
    _enforce(request, scope="course-join", requests=settings.join_rate_limit_requests,
             window_seconds=settings.course_rate_limit_window_seconds)


def enforce_question_rate_limit(request: Request) -> None:
    _enforce(request, scope="course-question", requests=settings.question_rate_limit_requests,
             window_seconds=settings.course_rate_limit_window_seconds)


def enforce_account_rate_limit(request: Request) -> None:
    _enforce(request, scope="account:" + request.url.path,
             requests=settings.account_rate_limit_requests,
             window_seconds=settings.account_rate_limit_window_seconds)
