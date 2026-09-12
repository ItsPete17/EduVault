"""Account lifecycle boundaries without database/network dependencies."""
from datetime import timedelta
from urllib.parse import urlsplit, parse_qs
import pytest
from pydantic import ValidationError
from app.core.config import Settings, settings
from app.core.enums import UserRole
from app.core.identity_security import token_digest, utcnow
from app.core.security import create_access_token, verify_password
from app.schemas.identity import GoogleStart
from app.services.account import AccountService
from app.services.sessions import SessionService, REFRESH_COOKIE
from tests.test_auth import users as users, api_request, register_student, login, PASSWORD

ORIGIN = {"Origin": "http://127.0.0.1:5173"}


def raw_mail(mail):
    return parse_qs(urlsplit(mail.messages[-1]["link"]).fragment)["token"][0]


def verified(users, mail):
    assert register_student().status_code == 201
    raw = raw_mail(mail)
    assert api_request("POST", "/api/v1/auth/verify-email", json={"token": raw}).status_code == 200
    return users.get_by_email("taylor.morgan@example.edu")


def bearer(response):
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def test_registration_is_unverified_student_with_hashed_single_use_token(users, captured_mail):
    response = register_student()
    assert response.status_code == 201 and response.json()["role"] == "student"
    assert response.json()["email_verified_at"] is None
    raw = raw_mail(captured_mail)
    assert raw not in response.text and len(raw) >= 43
    assert token_digest(raw, "verify_email") in users.identity.tokens
    assert raw not in users.identity.tokens
    assert login().status_code == 403
    assert login().json()["detail"]["code"] == "verification_required"


def test_verification_enables_login_without_role_elevation(users, captured_mail):
    user = verified(users, captured_mail)
    assert user.role == UserRole.STUDENT and user.email_verified_at
    response = login()
    assert response.status_code == 200
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(response)).status_code == 200


@pytest.mark.parametrize("purpose,route", [("verify_email", "verify-email"), ("reset_password", "reset-password")])
@pytest.mark.parametrize("fault", ["expired", "used", "wrong_purpose", "wrong_email", "inactive", "unknown"])
def test_account_tokens_reject_invalid_states(users, captured_mail, purpose, route, fault):
    user = verified(users, captured_mail) if purpose == "reset_password" else None
    if user is None:
        register_student()
        user = users.get_by_email("taylor.morgan@example.edu")
    else:
        api_request("POST", "/api/v1/auth/forgot-password", json={"email": user.email})
    raw = raw_mail(captured_mail)
    record = users.identity.tokens[token_digest(raw, purpose)]
    if fault == "expired": record.expires_at = utcnow() - timedelta(seconds=1)
    if fault == "used": record.consumed_at = utcnow()
    if fault == "wrong_purpose": record.purpose = "other"
    if fault == "wrong_email": record.email = "different@example.edu"
    if fault == "inactive": user.is_active = False
    if fault == "unknown": raw = "x" * 43
    payload = {"token": raw}
    if purpose == "reset_password": payload["new_password"] = "ChangedPassphrase123!"
    response = api_request("POST", "/api/v1/auth/" + route, json=payload)
    assert response.status_code == 400
    assert raw not in response.text


@pytest.mark.parametrize("route", ["verify-email", "reset-password"])
@pytest.mark.parametrize("raw", ["", "tiny", "x" * 201, None])
def test_malformed_tokens_never_echo_input(users, route, raw):
    payload = {"token": raw, **({"new_password": "NewPassphrase123!"} if route == "reset-password" else {})}
    response = api_request("POST", "/api/v1/auth/" + route, json=payload)
    assert response.status_code == 422
    assert "input" not in response.text and "NewPassphrase123!" not in response.text


def test_resend_replaces_previous_token_after_cooldown(users, captured_mail):
    register_student()
    old = raw_mail(captured_mail)
    old_record = users.identity.tokens[token_digest(old, "verify_email")]
    old_record.created_at -= timedelta(seconds=61)
    assert api_request("POST", "/api/v1/auth/verification/resend", json={"email": "taylor.morgan@example.edu"}).status_code == 200
    new = raw_mail(captured_mail)
    assert old != new and old_record.consumed_at
    assert api_request("POST", "/api/v1/auth/verify-email", json={"token": old}).status_code == 400
    assert api_request("POST", "/api/v1/auth/verify-email", json={"token": new}).status_code == 200
    assert api_request("POST", "/api/v1/auth/verify-email", json={"token": new}).status_code == 400


@pytest.mark.parametrize("route", ["forgot-password", "verification/resend"])
def test_mail_response_neutral_and_cooldown(users, captured_mail, route):
    verified(users, captured_mail)
    present = api_request("POST", "/api/v1/auth/" + route, json={"email": "taylor.morgan@example.edu"})
    missing = api_request("POST", "/api/v1/auth/" + route, json={"email": "absent@example.edu"})
    assert present.json() == missing.json() and present.status_code == missing.status_code == 200
    count = len(captured_mail.messages)
    api_request("POST", "/api/v1/auth/" + route, json={"email": "taylor.morgan@example.edu"})
    assert len(captured_mail.messages) == count


@pytest.mark.parametrize("route,payload", [
    ("forgot-password", {"email": "missing@example.edu"}),
    ("verification/resend", {"email": "missing@example.edu"}),
    ("verify-email", {"token": "x" * 43}),
    ("reset-password", {"token": "x" * 43, "new_password": "Passphrase123!"}),
])
def test_identity_rate_limits(users, monkeypatch, route, payload):
    monkeypatch.setattr(settings, "account_rate_limit_requests", 1)
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    api_request("POST", "/api/v1/auth/" + route, json=payload)
    response = api_request("POST", "/api/v1/auth/" + route, json=payload)
    assert response.status_code == 429 and response.headers["Retry-After"]


def test_password_change_preserves_current_only_and_rejects_old_password(users, captured_mail):
    user = verified(users, captured_mail)
    first, second = login(), login()
    result = api_request("POST", "/api/v1/account/password", headers=bearer(first),
                         json={"current_password": PASSWORD, "new_password": "New Secure Passphrase"})
    assert result.status_code == 204
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(first)).status_code == 200
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(second)).status_code == 401
    assert login(password=PASSWORD).status_code == 401
    assert login(password="New Secure Passphrase").status_code == 200
    assert user.password_changed_at
    assert (user.id, "password_changed") in users.identity.notifications


@pytest.mark.parametrize("current,new,status", [
    ("incorrect", "NewPassphrase123", 400), (PASSWORD, PASSWORD, 400),
    (PASSWORD, "short", 422), (PASSWORD, " " * 12, 422),
    (PASSWORD, "x" * 129, 422), (PASSWORD, "abcdefgh\x00", 422),
])
def test_password_change_policy(users, captured_mail, current, new, status):
    user = verified(users, captured_mail)
    original = user.hashed_password
    response = api_request("POST", "/api/v1/account/password", headers=bearer(login()),
                          json={"current_password": current, "new_password": new})
    assert response.status_code == status and user.hashed_password == original
    assert "input" not in response.text


def test_reset_revokes_all_sessions_and_is_one_use(users, captured_mail):
    user = verified(users, captured_mail)
    sessions = [login(), login()]
    api_request("POST", "/api/v1/auth/forgot-password", json={"email": user.email})
    raw = raw_mail(captured_mail)
    result = api_request("POST", "/api/v1/auth/reset-password", json={"token": raw, "new_password": "Brand new passphrase"})
    assert result.status_code == 200 and "access_token" not in result.text
    for session in sessions:
        assert api_request("GET", "/api/v1/auth/me", headers=bearer(session)).status_code == 401
    assert verify_password("Brand new passphrase", user.hashed_password)
    assert api_request("POST", "/api/v1/auth/reset-password", json={"token": raw, "new_password": "Brand new passphrase"}).status_code == 400
    assert login(password="Brand new passphrase").status_code == 200


@pytest.mark.parametrize("remember", [False, True])
def test_session_creation_cookie_and_remember_policy(users, captured_mail, remember):
    user = verified(users, captured_mail)
    response = api_request("POST", "/api/v1/auth/login", data={"username": user.email, "password": PASSWORD, "remember_me": str(remember).lower()})
    assert response.status_code == 200
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/api/v1/auth" in cookie
    assert ("Max-Age" in cookie) is remember
    session = users.identity.sessions(user.id)[0]
    expected = timedelta(days=settings.remembered_session_days) if remember else timedelta(hours=settings.session_hours)
    assert abs((session.expires_at - session.created_at - expected).total_seconds()) < 1
    raw = response.cookies[REFRESH_COOKIE]
    assert raw not in users.identity.credentials
    assert token_digest(raw, "refresh") in users.identity.credentials
    assert raw not in response.text


def test_refresh_rotation_and_replay_revokes_family(users, captured_mail):
    verified(users, captured_mail)
    signed = login()
    raw = signed.cookies[REFRESH_COOKIE]
    response = api_request("POST", "/api/v1/auth/refresh", headers=ORIGIN, cookies={REFRESH_COOKIE: raw})
    assert response.status_code == 200
    new = response.cookies[REFRESH_COOKIE]
    assert new != raw
    replay = api_request("POST", "/api/v1/auth/refresh", headers=ORIGIN, cookies={REFRESH_COOKIE: raw})
    assert replay.status_code == 401
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(response)).status_code == 401
    assert api_request("POST", "/api/v1/auth/refresh", headers=ORIGIN, cookies={REFRESH_COOKIE: new}).status_code == 401


@pytest.mark.parametrize("condition", ["expired", "revoked", "inactive", "unverified"])
def test_session_state_enforced_for_access_and_refresh(users, captured_mail, condition):
    user = verified(users, captured_mail)
    response = login()
    session = users.identity.sessions(user.id)[0]
    if condition == "expired": session.expires_at = utcnow() - timedelta(seconds=1)
    if condition == "revoked": session.revoked_at = utcnow()
    if condition == "inactive": user.is_active = False
    if condition == "unverified": user.email_verified_at = None
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(response)).status_code == 401
    assert api_request("POST", "/api/v1/auth/refresh", headers=ORIGIN, cookies={REFRESH_COOKIE: response.cookies[REFRESH_COOKIE]}).status_code == 401


@pytest.mark.parametrize("origin", [None, "https://evil.example", "null"])
@pytest.mark.parametrize("path", ["/auth/refresh", "/auth/logout", "/auth/google/start"])
def test_cookie_operations_reject_untrusted_origin(users, origin, path):
    result = api_request("POST", "/api/v1" + path, headers={"Origin": origin} if origin else {}, json={})
    assert result.status_code == 403


def test_owner_session_list_and_logout_all(users, captured_mail):
    user = verified(users, captured_mail)
    first, second = login(), login()
    result = api_request("GET", "/api/v1/account/sessions", headers=bearer(first))
    assert result.status_code == 200 and len(result.json()) == 2
    assert sum(row["current"] for row in result.json()) == 1
    assert all("token" not in key for row in result.json() for key in row)
    assert api_request("POST", "/api/v1/account/sessions/revoke-all", headers=bearer(first)).status_code == 204
    for signed in (first, second):
        assert api_request("GET", "/api/v1/auth/me", headers=bearer(signed)).status_code == 401
    assert not users.identity.sessions(user.id)


def test_logout_current_needs_only_cookie_and_revokes_access(users, captured_mail):
    verified(users, captured_mail)
    first, other = login(), login()
    result = api_request("POST", "/api/v1/auth/logout", headers=ORIGIN, cookies={REFRESH_COOKIE: first.cookies[REFRESH_COOKIE]})
    assert result.status_code == 204
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(first)).status_code == 401
    assert api_request("GET", "/api/v1/auth/me", headers=bearer(other)).status_code == 200


def test_legacy_jwt_is_rejected_and_role_loaded_from_database(users, captured_mail):
    user = verified(users, captured_mail)
    legacy = create_access_token(user.id, user.role)
    assert api_request("GET", "/api/v1/auth/me", headers={"Authorization": "Bearer " + legacy}).status_code == 401
    headers = bearer(login())
    user.role = UserRole.LECTURER
    assert api_request("GET", "/api/v1/auth/me", headers=headers).json()["role"] == "lecturer"
    user.role = UserRole.STUDENT
    assert api_request("GET", "/api/v1/resources/mine", headers=headers).status_code == 403


@pytest.mark.parametrize("payload", [{"role": "admin"}, {"email": "other@example.edu"}, {"is_active": False}, {"full_name": " "}])
def test_profile_rejects_identity_or_role_mutation(users, captured_mail, payload):
    verified(users, captured_mail)
    assert api_request("PATCH", "/api/v1/account", headers=bearer(login()), json=payload).status_code == 422


def test_profile_updates_name_only(users, captured_mail):
    verified(users, captured_mail)
    result = api_request("PATCH", "/api/v1/account", headers=bearer(login()), json={"full_name": "  Updated   Student "})
    assert result.status_code == 200 and result.json()["full_name"] == "Updated Student"
    assert result.json()["has_password"] and not result.json()["google_connected"]
    assert "hashed_password" not in result.text


@pytest.mark.parametrize("values", [
    {"google_client_id": "client-only"},
    {"frontend_url": "https://app.example/evil"},
    {"google_client_id": "client", "google_client_secret": "secret", "google_redirect_uri": "https://app.example/evil"},
    {"session_hours": 25}, {"remembered_session_days": 91}, {"reset_token_minutes": 121},
    {"account_rate_limit_requests": 0},
])
def test_identity_configuration_rejects_unsafe_values(values):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)


def test_google_unconfigured_is_controlled(users):
    assert api_request("GET", "/api/v1/auth/google/config").json() == {"enabled": False}
    assert api_request("POST", "/api/v1/auth/google/start", headers=ORIGIN, json={}).status_code == 503


def test_google_start_rejects_return_url_or_role_inputs():
    for payload in ({"return_url": "https://evil.example"}, {"role": "admin"}, {"subject": "injected"}):
        with pytest.raises(ValidationError): GoogleStart(**payload)
