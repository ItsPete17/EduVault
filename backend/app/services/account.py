"""Verification, recovery and self-service account rules."""
from datetime import timedelta
import logging
from fastapi import HTTPException
from app.core.config import settings
from app.core.identity_security import random_token, token_digest, utcnow
from app.core.security import hash_password, verify_password
from app.core.validation import normalize_email
from app.models.identity import AccountToken

logger = logging.getLogger(__name__)
NEUTRAL_MAIL = {"message": "If an eligible account exists, an email with the next step has been sent."}


class AccountService:
    def __init__(self, repo, mail):
        self.repo = repo
        self.mail = mail

    def send_token(self, email, purpose):
        user = self.repo.user_by_email(normalize_email(email))
        if not user:
            return
        user = self.repo.lock_user(user.id)
        eligible = user.is_active and ((purpose == "verify_email" and user.email_verified_at is None)
                                     or (purpose == "reset_password" and user.email_verified_at is not None))
        if not eligible or settings.email_backend == "disabled":
            return
        now = utcnow()
        latest = self.repo.latest_token(user.id, purpose)
        if latest and latest > now - timedelta(seconds=60):
            return
        raw = random_token()
        lifetime = settings.verification_token_minutes if purpose == "verify_email" else settings.reset_token_minutes
        self.repo.invalidate_tokens(user.id, purpose)
        record = AccountToken(token_hash=token_digest(raw, purpose), user_id=user.id, purpose=purpose,
            email=user.email, created_at=now, expires_at=now + timedelta(minutes=lifetime))
        self.repo.save(record)
        page = "/verify-email" if purpose == "verify_email" else "/reset-password"
        # Fragment is not sent in HTTP requests/referrers/access logs.
        try:
            self.mail.deliver(user.email, purpose, settings.frontend_url + page + "#token=" + raw)
        except Exception:
            logger.error("Account email delivery unavailable", extra={"event": "mail_failed"})
            # Neutral public response; resend may retry after the bounded cooldown.

    def consume(self, raw, purpose, password=None):
        digest = token_digest(raw, purpose)
        record = self.repo.token(digest)
        if not record:
            raise HTTPException(400, "This link is invalid, expired, or already used.")
        user = self.repo.lock_user(record.user_id)
        record = self.repo.token(digest, lock=True)
        if (not user or not user.is_active or not record or record.consumed_at is not None or
            record.expires_at <= utcnow() or record.purpose != purpose or record.email != user.email):
            raise HTTPException(400, "This link is invalid, expired, or already used.")
        now = utcnow()
        if purpose == "verify_email":
            if user.email_verified_at is not None:
                raise HTTPException(400, "This link is invalid, expired, or already used.")
            user.email_verified_at = now
            event = "email_verified"
        else:
            if user.email_verified_at is None:
                raise HTTPException(400, "This link is invalid, expired, or already used.")
            user.hashed_password = hash_password(password)
            user.password_changed_at = now
            self.repo.revoke_sessions(user.id)
            event = "password_reset"
        self.repo.invalidate_tokens(user.id)
        self.repo.notify(user.id, event)
        self.repo.save(user)
        logger.info("Account security operation completed", extra={"event": event, "user_id": user.id})

    def profile(self, user):
        identity = self.repo.identity(user_id=user.id)
        return {"id": user.id, "full_name": user.full_name, "email": user.email, "role": user.role,
                "is_active": user.is_active, "email_verified_at": user.email_verified_at,
                "created_at": user.created_at, "last_login_at": user.last_login_at,
                "password_changed_at": user.password_changed_at,
                "has_password": user.hashed_password is not None, "google_connected": identity is not None}

    def update_profile(self, user, data):
        user = self.repo.lock_user(user.id)
        user.full_name = data.full_name
        self.repo.save(user)
        return self.profile(user)

    def change_password(self, user, sid, data):
        user = self.repo.lock_user(user.id)
        current, new = data.current_password.get_secret_value(), data.new_password.get_secret_value()
        if not user.hashed_password or not verify_password(current, user.hashed_password):
            raise HTTPException(400, "Current password is incorrect.")
        if verify_password(new, user.hashed_password):
            raise HTTPException(400, "Choose a different new password.")
        user.hashed_password = hash_password(new)
        user.password_changed_at = utcnow()
        self.repo.invalidate_tokens(user.id)
        self.repo.revoke_sessions(user.id, except_id=sid)
        self.repo.notify(user.id, "password_changed")
        self.repo.save(user)
        logger.info("Password changed", extra={"event": "password_changed", "user_id": user.id})

    def require_reauthentication(self, user, sid, password):
        if user.hashed_password:
            if password is None or not verify_password(password.get_secret_value(), user.hashed_password):
                raise HTTPException(400, "Confirm your current password.")
        else:
            session = self.repo.session(sid)
            if not session or session.auth_method != "google" or session.created_at < utcnow() - timedelta(minutes=10):
                raise HTTPException(403, "Sign in with Google again before changing connected accounts.")

    def unlink_google(self, user, sid, data):
        user = self.repo.lock_user(user.id)
        if not user.hashed_password:
            raise HTTPException(409, "Set a password through the recovery email flow before disconnecting Google.")
        self.require_reauthentication(user, sid, data.current_password)
        identity = self.repo.identity(user_id=user.id)
        if not identity:
            raise HTTPException(404, "Google is not connected.")
        self.repo.remove_identity(identity)
        self.repo.revoke_sessions(user.id, except_id=sid)
        self.repo.notify(user.id, "google_disconnected")
        self.repo.save()
        logger.info("Google identity disconnected", extra={"event": "google_disconnected", "user_id": user.id})
