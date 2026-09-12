"""Security-log/outbox hygiene and real PostgreSQL concurrent token consumption."""
import asyncio
import json
import logging
from datetime import timedelta
import pytest
from app.core.config import settings
from app.core.logging import JsonLogFormatter
from app.core.identity_security import random_token, token_digest, utcnow
from app.services.email import DevelopmentEmailProvider
from app.middleware.security import SecurityMiddleware


def test_exception_logs_never_include_secret_bearing_exception_text():
    try:
        raise RuntimeError("password=private-password token=private-token")
    except RuntimeError as exc:
        record = logging.LogRecord("app.security", logging.ERROR, __file__, 1, "Safe failure", (), (type(exc), exc, exc.__traceback__))
    output = JsonLogFormatter().format(record)
    assert "private-password" not in output and "private-token" not in output
    assert "RuntimeError" in output and "exception_frames" in output


def test_oauth_callback_query_is_removed_before_server_access_log():
    observed = {}
    scope = {"type": "http", "path": "/api/v1/auth/google/callback", "query_string": b"code=secret-code&state=secret-state", "headers": []}
    async def application(scope, receive, send):
        assert b"secret-code" in scope["query_string"]  # Available to callback validation.
        await send({"type": "http.response.start", "status": 303, "headers": []})
        await send({"type": "http.response.body", "body": b""})
    async def send(message):
        if message["type"] == "http.response.start": observed["query"] = scope["query_string"]
    async def receive(): return {"type": "http.request"}
    asyncio.run(SecurityMiddleware(application)(scope, receive, send))
    assert observed["query"] == b""


def test_private_development_outbox_is_locally_retrievable(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(settings, "app_env", "test")
    provider = DevelopmentEmailProvider(tmp_path / "private-mail")
    provider.deliver("student@example.edu", "verify_email", "http://127.0.0.1:5173/verify-email#token=private-test-token")
    paths = list((tmp_path / "private-mail").glob("*.json"))
    assert len(paths) == 1
    assert json.loads(paths[0].read_text())["link"].endswith("private-test-token")
    assert "private-test-token" not in caplog.text


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_development_mail_never_delivers_outside_development(tmp_path, monkeypatch, environment):
    monkeypatch.setattr(settings, "app_env", environment)
    with pytest.raises(RuntimeError):
        DevelopmentEmailProvider(tmp_path).deliver("student@example.edu", "reset_password", "test-secret")
    assert list(tmp_path.iterdir()) == []


@pytest.mark.postgres
@pytest.mark.skipif(not settings.test_database_url, reason="Dedicated PostgreSQL test database required")
@pytest.mark.parametrize("operation", ["refresh", "reset"])
def test_concurrent_token_consumption_is_single_use(operation):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from uuid import uuid4
    from fastapi import HTTPException
    from sqlalchemy import create_engine, delete
    from sqlalchemy.engine import make_url
    from sqlalchemy.orm import Session
    from app.core.enums import UserRole
    from app.models.user import User
    from app.models.identity import AccountToken
    from app.repositories.identity import IdentityRepository
    from app.services.sessions import SessionService
    from app.services.account import AccountService
    from tests.test_postgres_identity import PASSWORD_HASH
    target, development = make_url(settings.test_database_url), make_url(settings.database_url)
    identify = lambda url: (url.host, url.port or 5432, url.database)
    assert target.get_backend_name() == "postgresql" and "test" in target.database.lower() and identify(target) != identify(development)
    engine = create_engine(target)
    user_id = None
    try:
        with Session(engine, expire_on_commit=False) as db:
            user = User(full_name="Concurrent Test", email=uuid4().hex + "@example.edu", role=UserRole.STUDENT,
                        hashed_password=PASSWORD_HASH, email_verified_at=utcnow(), is_active=True)
            db.add(user); db.commit(); user_id = user.id
            _, raw, session = SessionService(IdentityRepository(db)).issue(user)
            sid = session.id
            if operation == "reset":
                raw = random_token()
                db.add(AccountToken(user_id=user.id, email=user.email, purpose="reset_password",
                    token_hash=token_digest(raw, "reset_password"), created_at=utcnow(), expires_at=utcnow() + timedelta(minutes=30)))
                db.commit()
        barrier = Barrier(2)
        def consume():
            with Session(engine) as db:
                repo = IdentityRepository(db)
                barrier.wait(timeout=10)
                try:
                    if operation == "refresh": SessionService(repo).refresh(raw)
                    else: AccountService(repo, None).consume(raw, "reset_password", "New concurrent passphrase")
                    return 200
                except HTTPException as error:
                    db.rollback()
                    return error.status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(consume) for _ in range(2)]
            results = sorted(future.result(timeout=30) for future in futures)
        assert results == ([200, 401] if operation == "refresh" else [200, 400])
        with Session(engine) as db:
            assert IdentityRepository(db).session(sid).revoked_at is not None
    finally:
        if user_id is not None:
            with engine.begin() as connection:
                connection.execute(delete(User).where(User.id == user_id))
        engine.dispose()
