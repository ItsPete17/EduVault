"""Signed OIDC claims are checked by maintained JOSE/Authlib libraries."""
import time
import pytest
from joserfc import jwt
from joserfc.jwk import RSAKey
from app.core.config import settings
from app.services.google_identity import validate_google_id_token, GoogleProvider

KEY = RSAKey.generate_key(parameters={"kid": "identity-test"})
KEYS = {"keys": [KEY.as_dict()]}


@pytest.fixture
def claims(monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "test-client")
    return {"iss": "https://accounts.google.com", "aud": "test-client", "sub": "stable-subject",
            "exp": int(time.time()) + 300, "iat": int(time.time()), "nonce": "expected-nonce",
            "email": "student@example.edu", "email_verified": True, "name": "Student"}


def encode(claims, key=KEY):
    return jwt.encode({"alg": "RS256", "kid": "identity-test"}, claims, key)


def test_valid_google_claims(claims):
    result = validate_google_id_token(encode(claims), KEYS, "expected-nonce")
    assert result == {"subject": "stable-subject", "email": "student@example.edu", "name": "Student"}


@pytest.mark.parametrize("field,value", [
    ("iss", "https://evil.example"), ("aud", "another-client"),
    ("nonce", "different"), ("email_verified", False), ("email_verified", "true"),
    ("email", "not-an-email"), ("sub", ""), ("sub", "x" * 256),
    ("exp", 1), ("iat", 9999999999), ("azp", "another-client"),
])
def test_invalid_google_claims(claims, field, value):
    claims[field] = value
    with pytest.raises(Exception):
        validate_google_id_token(encode(claims), KEYS, "expected-nonce")


@pytest.mark.parametrize("field", ["iss", "aud", "exp", "iat", "sub", "nonce", "email", "email_verified"])
def test_missing_google_claims(claims, field):
    claims.pop(field)
    with pytest.raises(Exception):
        validate_google_id_token(encode(claims), KEYS, "expected-nonce")


def test_google_wrong_signature(claims):
    wrong = RSAKey.generate_key(parameters={"kid": "identity-test"})
    with pytest.raises(Exception):
        validate_google_id_token(encode(claims, wrong), KEYS, "expected-nonce")


def test_google_authorization_uses_pkce_nonce_and_fixed_callback(monkeypatch):
    import asyncio
    import base64
    import hashlib
    from urllib.parse import parse_qs, urlsplit
    monkeypatch.setattr(settings, "google_client_id", "test-client")
    monkeypatch.setattr(settings, "google_client_secret", "test-secret")
    verifier = "v" * 43
    url = asyncio.run(GoogleProvider().authorization_url("state-proof", "nonce-proof", verifier))
    query = parse_qs(urlsplit(url).query)
    assert query["state"] == ["state-proof"] and query["nonce"] == ["nonce-proof"]
    assert query["response_type"] == ["code"] and query["code_challenge_method"] == ["S256"]
    assert query["code_challenge"] == [base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()]
    assert query["redirect_uri"] == [settings.google_redirect_uri]
    assert "test-secret" not in url and verifier not in url
