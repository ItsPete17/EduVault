import pytest

from app.core.config import settings
from tests.test_resource_files import PDF_BYTES, FileContext, api_request, auth
from tests.test_resource_files import context as context


def test_registration_limit_is_independent_of_login(context: FileContext, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "auth_rate_limit_requests", 1)
    payload = {"full_name": "Rate Limit Student", "email": "rate-student@example.edu", "password": "ValidPassword123!"}
    assert api_request("POST", "/api/v1/auth/register", json=payload).status_code == 201
    limited = api_request("POST", "/api/v1/auth/register", json={**payload, "email": "blocked@example.edu"})
    assert limited.status_code == 429
    assert int(limited.headers["retry-after"]) >= 1 and limited.headers["x-request-id"]
    assert context.users.get_by_email("blocked@example.edu") is None
    from app.core.identity_security import utcnow
    context.users.get_by_email(payload["email"]).email_verified_at = utcnow()
    assert api_request("POST", "/api/v1/auth/login", data={"username": payload["email"], "password": payload["password"]}).status_code == 200


def test_upload_limit_prevents_extra_attachment_and_storage(context: FileContext, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "upload_rate_limit_requests", 1)
    path = f"/api/v1/resources/{context.resource.id}/files"
    def upload():
        return api_request("POST", path, headers=auth(context.lecturer), files={"file": ("notes.pdf", PDF_BYTES, "application/pdf")})
    assert upload().status_code == 201
    before = {path for path in context.storage_root.rglob("*") if path.is_file()}
    limited = upload()
    assert limited.status_code == 429
    assert limited.json() == {"detail": "Too many requests. Please try again later."}
    assert int(limited.headers["retry-after"]) >= 1 and limited.headers["x-request-id"]
    assert len(api_request("GET", path, headers=auth(context.lecturer)).json()) == 1
    assert {path for path in context.storage_root.rglob("*") if path.is_file()} == before
