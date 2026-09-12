"""One session architecture for password and Google sign-in."""
from datetime import timedelta
from uuid import uuid4
import logging
from fastapi import HTTPException
from app.core.config import settings
from app.core.identity_security import device_label, random_token, token_digest, utcnow
from app.core.security import create_access_token
from app.models.identity import RefreshCredential, UserSession
from app.schemas.auth import TokenResponse

logger = logging.getLogger(__name__)
REFRESH_COOKIE = "eduvault_refresh"


def require_browser_origin(request):
    # Cookies alone never authorize refresh/login CSRF from another origin.
    origin = request.headers.get("origin")
    if origin not in settings.cors_origins:
        raise HTTPException(403, "A trusted application origin is required.")


def cookie_secure():
    return settings.app_env in {"staging", "production"}


def set_refresh_cookie(response, raw, session):
    remaining = max(0, int((session.expires_at - utcnow()).total_seconds()))
    response.set_cookie(REFRESH_COOKIE, raw, httponly=True, secure=cookie_secure(),
        samesite="lax", path=settings.api_v1_prefix + "/auth",
        max_age=remaining if session.remember_me else None)
    response.headers["Cache-Control"] = "no-store"


def clear_refresh_cookie(response):
    response.delete_cookie(REFRESH_COOKIE, path=settings.api_v1_prefix + "/auth",
        secure=cookie_secure(), httponly=True, samesite="lax")
    response.headers["Cache-Control"] = "no-store"


class SessionService:
    def __init__(self, repo):
        self.repo = repo

    def issue(self, user, remember=False, user_agent="", method="password"):
        user = self.repo.lock_user(user.id)
        if not user or not user.is_active or user.email_verified_at is None:
            raise HTTPException(401, "Could not validate credentials")
        now = utcnow()
        lifetime = timedelta(days=settings.remembered_session_days) if remember else timedelta(hours=settings.session_hours)
        # Bound active sessions without tracking/fingerprinting devices.
        active = self.repo.sessions(user.id)
        if len(active) >= 100:
            self.repo.revoke_sessions(user.id, session_id=active[-1].id)
        session = UserSession(id=str(uuid4()), user_id=user.id, created_at=now, last_seen_at=now,
            expires_at=now + lifetime, revoked_at=None, device_label=device_label(user_agent),
            auth_method=method, remember_me=remember)
        raw = random_token()
        credential = RefreshCredential(token_hash=token_digest(raw, "refresh"), session_id=session.id, created_at=now)
        user.last_login_at = now
        self.repo.save(session, credential, user)
        logger.info("Authentication session created", extra={"event": "login_success", "user_id": user.id})
        return self.access(user, session), raw, session

    @staticmethod
    def access(user, session):
        seconds = max(1, min(settings.access_token_expire_minutes * 60, int((session.expires_at - utcnow()).total_seconds())))
        return TokenResponse(access_token=create_access_token(user.id, user.role,
            expires_delta=timedelta(seconds=seconds), session_id=session.id), expires_in=seconds)

    def refresh(self, raw):
        if not raw or len(raw) > 200:
            raise HTTPException(401, "Could not validate credentials")
        digest = token_digest(raw, "refresh")
        credential = self.repo.credential(digest)
        session = self.repo.session(credential.session_id) if credential else None
        if not session:
            raise HTTPException(401, "Could not validate credentials")
        user = self.repo.lock_user(session.user_id)
        session = self.repo.session(session.id, lock=True)
        credential = self.repo.credential(digest, lock=True)
        if not session or not credential:
            raise HTTPException(401, "Could not validate credentials")
        if credential.used_at is not None:
            self.repo.revoke_sessions(session.user_id, session_id=session.id)
            self.repo.save()
            logger.warning("Refresh replay revoked session", extra={"event": "refresh_replay", "user_id": session.user_id})
            raise HTTPException(401, "Could not validate credentials")
        if not user or not user.is_active or user.email_verified_at is None or session.revoked_at or session.expires_at <= utcnow():
            raise HTTPException(401, "Could not validate credentials")
        now = utcnow()
        credential.used_at = now
        session.last_seen_at = now
        replacement = random_token()
        self.repo.save(credential, session, RefreshCredential(
            token_hash=token_digest(replacement, "refresh"), session_id=session.id, created_at=now))
        return self.access(user, session), replacement, session

    def list(self, user, current_id):
        return [dict(id=row.id, current=row.id == current_id, device_label=row.device_label,
            auth_method=row.auth_method, created_at=row.created_at, last_seen_at=row.last_seen_at,
            expires_at=row.expires_at) for row in self.repo.sessions(user.id)]

    def revoke(self, user, current_id, *, target=None, others=False):
        self.repo.lock_user(user.id)
        if target:
            row = self.repo.session(target)
            if not row or row.user_id != user.id:
                raise HTTPException(404, "Session not found")
        self.repo.revoke_sessions(user.id, except_id=current_id if others else None, session_id=target)
        self.repo.notify(user.id, "sessions_revoked")
        self.repo.save()
        logger.info("User revoked sessions", extra={"event": "sessions_revoked", "user_id": user.id})
