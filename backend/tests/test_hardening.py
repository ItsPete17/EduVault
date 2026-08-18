import asyncio
from io import BytesIO

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.api.dependencies import get_storage_service, get_user_repository
from app.api.error_handlers import register_exception_handlers
from app.core.config import Settings, settings
from app.core.rate_limit import InMemoryRateLimiter
from app.db.session import get_db
from app.main import app
from app.middleware.security import SecurityMiddleware
from app.services.storage import StagedFile, StorageService
from tests.fakes import InMemoryUserRepository


def api_request(method: str, path: str, **kwargs: object) -> Response:
    async def send() -> Response:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


class ReadinessSession:
    def __init__(self, *, available: bool = True) -> None:
        self.available = available

    def execute(self, _: object) -> object:
        if not self.available:
            raise SQLAlchemyError("database unavailable")
        return object()


class ReadinessStorage(StorageService):
    def __init__(self, *, available: bool = True) -> None:
        self.available = available

    def is_ready(self) -> bool:
        return self.available

    def stage(self, file_data: BytesIO, max_bytes: int) -> StagedFile:
        raise NotImplementedError

    def open(self, storage_key: str) -> BytesIO:
        raise NotImplementedError

    def promote(self, staged_key: str, destination_key: str) -> None:
        raise NotImplementedError

    def quarantine(self, storage_key: str) -> str | None:
        raise NotImplementedError

    def restore(self, quarantined_key: str, destination_key: str) -> None:
        raise NotImplementedError

    def exists(self, storage_key: str) -> bool:
        raise NotImplementedError

    def delete(self, storage_key: str) -> None:
        raise NotImplementedError


def test_security_headers_and_generated_request_id_are_returned() -> None:
    response = api_request("GET", "/api/v1/health")

    assert response.status_code == 200
    assert len(response.headers["x-request-id"]) == 32
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]


def test_safe_request_id_is_preserved_and_unsafe_value_is_replaced() -> None:
    safe = api_request("GET", "/api/v1/health", headers={"X-Request-ID": "demo-123"})
    unsafe = api_request("GET", "/api/v1/health", headers={"X-Request-ID": "bad value"})

    assert safe.headers["x-request-id"] == "demo-123"
    assert unsafe.headers["x-request-id"] != "bad value"
    assert len(unsafe.headers["x-request-id"]) == 32


def test_cors_preflight_also_receives_correlation_and_security_headers() -> None:
    response = api_request(
        "OPTIONS",
        "/api/v1/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert response.headers["x-request-id"]
    assert response.headers["x-content-type-options"] == "nosniff"


def test_process_local_rate_limiter_uses_a_sliding_window() -> None:
    limiter = InMemoryRateLimiter()

    assert limiter.retry_after("login", "client", requests=2, window_seconds=60, now=10) is None
    assert limiter.retry_after("login", "client", requests=2, window_seconds=60, now=20) is None
    assert limiter.retry_after("login", "client", requests=2, window_seconds=60, now=30) == 40
    assert limiter.retry_after("login", "client", requests=2, window_seconds=60, now=71) is None


def test_login_rate_limit_returns_controlled_429(monkeypatch: pytest.MonkeyPatch) -> None:
    users = InMemoryUserRepository()
    app.dependency_overrides[get_user_repository] = lambda: users
    monkeypatch.setattr(settings, "auth_rate_limit_requests", 2)
    try:
        for _ in range(2):
            response = api_request(
                "POST",
                "/api/v1/auth/login",
                data={"username": "missing@example.edu", "password": "wrong-password"},
            )
            assert response.status_code == 401

        limited = api_request(
            "POST",
            "/api/v1/auth/login",
            data={"username": "missing@example.edu", "password": "wrong-password"},
        )
    finally:
        app.dependency_overrides.clear()

    assert limited.status_code == 429
    assert limited.json() == {"detail": "Too many requests. Please try again later."}
    assert int(limited.headers["retry-after"]) >= 1


def test_readiness_reports_database_and_storage_state() -> None:
    app.dependency_overrides[get_db] = lambda: ReadinessSession()
    app.dependency_overrides[get_storage_service] = lambda: ReadinessStorage()
    try:
        response = api_request("GET", "/api/v1/ready")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "service": "EduVault API",
        "checks": {"database": "ok", "storage": "ok"},
    }


def test_readiness_failure_is_safe_and_returns_503() -> None:
    app.dependency_overrides[get_db] = lambda: ReadinessSession(available=False)
    app.dependency_overrides[get_storage_service] = lambda: ReadinessStorage(available=False)
    try:
        response = api_request("GET", "/api/v1/ready")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["status"] == "not_ready"
    assert response.json()["checks"] == {
        "database": "unavailable",
        "storage": "unavailable",
    }
    assert "database unavailable" not in response.text


def test_unexpected_exception_response_is_safe_and_correlated() -> None:
    test_app = FastAPI()
    test_app.add_middleware(SecurityMiddleware)
    register_exception_handlers(test_app)

    @test_app.get("/explode")
    def explode() -> None:
        raise RuntimeError("private implementation detail")

    async def request_failure() -> Response:
        transport = ASGITransport(app=test_app, raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get("/explode")

    response = asyncio.run(request_failure())

    assert response.status_code == 500
    assert response.json()["detail"] == "An unexpected server error occurred."
    assert response.json()["request_id"] == response.headers["x-request-id"]
    assert "private implementation detail" not in response.text


@pytest.mark.parametrize(
    "overrides",
    [
        {"app_env": "production", "secret_key": "development-only-change-me"},
        {"cors_origins": ["*"]},
        {"database_url": "sqlite:///eduvault.db"},
        {"storage_path": "."},
    ],
)
def test_invalid_runtime_configuration_fails_closed(overrides: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **overrides)
