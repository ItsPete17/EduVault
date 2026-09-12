"""Google OIDC authorization-code flow, using Authlib and JOSE validation."""
import base64
import hashlib
import hmac
import json
import logging
from datetime import timedelta
import httpx
from authlib.integrations.httpx_client import AsyncOAuth2Client
from authlib.oidc.core import CodeIDToken
from cryptography.fernet import Fernet, InvalidToken
from joserfc import jwt
from joserfc.jwk import KeySet
from fastapi import HTTPException
from app.core.config import settings
from app.core.enums import UserRole
from app.core.identity_security import random_token, token_digest, utcnow
from app.models.identity import ExternalIdentity, OAuthAttempt
from app.models.user import User
from app.services.account import AccountService
from app.services.sessions import SessionService

logger = logging.getLogger(__name__)
GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
GOOGLE_KEYS = "https://www.googleapis.com/oauth2/v3/certs"
OAUTH_COOKIE = "eduvault_oauth"


def cookie_cipher():
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(("eduvault-oauth:" + settings.secret_key).encode()).digest()))


def validate_google_id_token(encoded, keys, nonce, access_token=None):
    # Signature and registered/nonce/at_hash claims are verified by libraries.
    decoded = jwt.decode(encoded, KeySet.import_key_set(keys), algorithms=["RS256"])
    claims = CodeIDToken(decoded.claims, decoded.header,
        options={"iss": {"essential": True, "values": ["https://accounts.google.com", "accounts.google.com"]},
                 "aud": {"essential": True, "value": settings.google_client_id}},
        params={"client_id": settings.google_client_id, "nonce": nonce, "access_token": access_token})
    claims.validate(leeway=60)
    if claims.get("email_verified") is not True or not isinstance(claims.get("email"), str):
        raise ValueError("Verified Google email required")
    if not isinstance(claims.get("sub"), str) or not 1 <= len(claims["sub"]) <= 255:
        raise ValueError("Invalid provider subject")
    from pydantic import TypeAdapter, EmailStr
    email = str(TypeAdapter(EmailStr).validate_python(claims["email"])).strip().casefold()
    return {"subject": claims["sub"], "email": email, "name": str(claims.get("name") or "Google Student")[:120]}


class GoogleProvider:
    def client(self):
        return AsyncOAuth2Client(settings.google_client_id, settings.google_client_secret,
            redirect_uri=settings.google_redirect_uri, scope="openid email profile",
            code_challenge_method="S256", token_endpoint_auth_method="client_secret_post",
            timeout=10, trust_env=False)

    async def authorization_url(self, state, nonce, verifier):
        async with self.client() as client:
            url, _ = client.create_authorization_url(GOOGLE_AUTHORIZE, state=state,
                nonce=nonce, code_verifier=verifier, prompt="select_account")
            return url

    async def exchange(self, code, nonce, verifier):
        async with self.client() as client:
            token = await client.fetch_token(GOOGLE_TOKEN, code=code, code_verifier=verifier)
        async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
            response = await client.get(GOOGLE_KEYS)
            response.raise_for_status()
            keys = response.json()
        return validate_google_id_token(token["id_token"], keys, nonce, token.get("access_token"))


def get_google_provider():
    return GoogleProvider()


class GoogleIdentityService:
    def __init__(self, repo, provider):
        self.repo = repo
        self.provider = provider

    @staticmethod
    def configured():
        return bool(settings.google_client_id and settings.google_client_secret)

    async def start(self, data, user=None, sid=None):
        if not self.configured():
            raise HTTPException(503, "Google sign-in is not configured.")
        if data.purpose == "link":
            if not user:
                raise HTTPException(401, "Sign in before connecting Google.")
            user = self.repo.lock_user(user.id)
            AccountService(self.repo, None).require_reauthentication(user, sid, data.current_password)
            if self.repo.identity(user_id=user.id):
                raise HTTPException(409, "Google is already connected.")
        elif user:
            raise HTTPException(409, "Sign out first, or connect Google from Settings.")
        state, nonce, verifier = random_token(), random_token(), random_token()
        record = OAuthAttempt(state_hash=token_digest(state, "oauth_state"),
            user_id=user.id if user else None, session_id=sid if user else None,
            expires_at=utcnow() + timedelta(minutes=10))
        self.repo.save(record)
        context = cookie_cipher().encrypt(json.dumps({"state": state, "nonce": nonce,
            "verifier": verifier, "remember": data.remember_me}).encode()).decode()
        return await self.provider.authorization_url(state, nonce, verifier), context

    async def callback(self, state, code, cookie, user_agent):
        try:
            context = json.loads(cookie_cipher().decrypt(cookie.encode(), ttl=600))
            if not hmac.compare_digest(context["state"], state):
                raise ValueError
        except (InvalidToken, ValueError, KeyError, TypeError, AttributeError):
            raise HTTPException(400, "Google sign-in could not be verified.") from None
        digest = token_digest(state, "oauth_state")
        attempt = self.repo.attempt(digest)
        if not attempt:
            raise HTTPException(400, "Google sign-in could not be verified.")
        # Single-use before outbound I/O. Link proof binds to the initiating session.
        if attempt.user_id:
            self.repo.lock_user(attempt.user_id)
        attempt = self.repo.attempt(digest, lock=True)
        if not attempt or attempt.consumed_at or attempt.expires_at <= utcnow():
            raise HTTPException(400, "Google sign-in could not be verified.")
        attempt.consumed_at = utcnow()
        self.repo.save(attempt)
        try:
            profile = await self.provider.exchange(code, context["nonce"], context["verifier"])
        except Exception:
            logger.warning("Google identity validation failed", extra={"event": "google_rejected"})
            raise HTTPException(400, "Google sign-in could not be verified.") from None
        if attempt.user_id:
            user = self.repo.lock_user(attempt.user_id)
            session = self.repo.session(attempt.session_id, lock=True)
            if (not user or not user.is_active or not user.email_verified_at or not session or
                session.user_id != user.id or session.revoked_at or session.expires_at <= utcnow()):
                raise HTTPException(401, "Sign in again before connecting Google.")
            if self.repo.identity(subject=profile["subject"]) or self.repo.identity(user_id=user.id):
                raise HTTPException(409, "This Google identity cannot be connected.")
            # No role/email overwrite. Proof of both accounts has been supplied.
            self.repo.notify(user.id, "google_connected")
            self.repo.save(ExternalIdentity(user_id=user.id, provider="google", subject=profile["subject"]))
            logger.info("Google identity connected", extra={"event": "google_connected", "user_id": user.id})
            return "connected", None
        identity = self.repo.identity(subject=profile["subject"])
        if identity:
            user = self.repo.lock_user(identity.user_id)
            # Unlink uses this same User lock. Recheck after acquiring it so a
            # concurrent unlink cannot authenticate a no-longer-linked identity.
            current_identity = self.repo.identity(subject=profile["subject"])
            if not current_identity or current_identity.user_id != user.id:
                raise HTTPException(401, "Google sign-in is unavailable for this account.")
        else:
            if self.repo.user_by_email(profile["email"]):
                raise HTTPException(409, "Sign in to your existing account, then connect Google in Settings.")
            user = User(full_name=profile["name"] or "Google Student", email=profile["email"],
                hashed_password=None, role=UserRole.STUDENT, is_active=True, email_verified_at=utcnow())
            self.repo.create_google_user(user, profile["subject"])
        if not user.is_active or not user.email_verified_at:
            raise HTTPException(401, "Google sign-in is unavailable for this account.")
        _, raw, session = SessionService(self.repo).issue(user, context["remember"], user_agent, method="google")
        return "signed_in", (raw, session)
