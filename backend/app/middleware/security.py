import re
import logging
from uuid import uuid4

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.request_context import reset_request_id, set_request_id


SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
logger = logging.getLogger(__name__)
SECURITY_HEADERS = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
)


def _request_id(scope: Scope) -> str:
    for name, value in scope.get("headers", []):
        if name.lower() == b"x-request-id":
            try:
                candidate = value.decode("ascii")
            except UnicodeDecodeError:
                break
            if SAFE_REQUEST_ID.fullmatch(candidate):
                return candidate
            break
    return uuid4().hex


class SecurityMiddleware:
    """Attach safe correlation and low-risk browser security headers."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = _request_id(scope)
        token = set_request_id(request_id)
        has_authorization = any(
            name.lower() == b"authorization" for name, _ in scope.get("headers", [])
        )
        response_started = False

        async def send_with_headers(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                headers = list(message.get("headers", []))
                existing = {name.lower() for name, _ in headers}
                if b"x-request-id" not in existing:
                    headers.append((b"x-request-id", request_id.encode("ascii")))
                for name, value in SECURITY_HEADERS:
                    if name not in existing:
                        headers.append((name, value))
                if (has_authorization or "/auth/" in scope.get("path", "") or "/account" in scope.get("path", "")) and b"cache-control" not in existing:
                    headers.append((b"cache-control", b"no-store"))
                message["headers"] = headers
                if scope.get("path", "").endswith("/auth/google/callback"):
                    # Uvicorn formats its access log at response start.
                    scope["query_string"] = b""
            await send(message)

        try:
            try:
                await self.app(scope, receive, send_with_headers)
            except Exception as exc:
                if response_started:
                    raise
                logger.error(
                    "Unhandled application exception",
                    exc_info=(type(exc), exc, exc.__traceback__),
                    extra={
                        "event": "unhandled_exception",
                        "path": scope.get("path", "unknown"),
                    },
                )
                response = JSONResponse(
                    status_code=500,
                    content={
                        "detail": "An unexpected server error occurred.",
                        "request_id": request_id,
                    },
                )
                await response(scope, receive, send_with_headers)
        finally:
            reset_request_id(token)
