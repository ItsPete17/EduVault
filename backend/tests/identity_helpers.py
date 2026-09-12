"""Test-only identity persistence; production authorization is never bypassed."""
from datetime import timedelta
from uuid import uuid4
from sqlalchemy.orm import object_session
from app.core.identity_security import utcnow
from app.core.security import create_access_token
from app.models.identity import AccountToken, RefreshCredential, UserSession


class MemoryIdentityRepository:
    def __init__(self, users):
        self.users = users
        self.session_rows = {}
        self.credentials = {}
        self.tokens = {}
        self.notifications = []

    def lock_user(self, user_id):
        return self.users.get_by_id(user_id)

    def user_by_email(self, email):
        return self.users.get_by_email(email)

    def session(self, sid, lock=False):
        return self.session_rows.get(sid)

    def sessions(self, user_id):
        return sorted([s for s in self.session_rows.values() if s.user_id == user_id
                       and not s.revoked_at and s.expires_at > utcnow()], key=lambda s: s.created_at, reverse=True)[:100]

    def credential(self, digest, lock=False):
        return self.credentials.get(digest)

    def token(self, digest, lock=False):
        return self.tokens.get(digest)

    def latest_token(self, user_id, purpose):
        return max((t.created_at for t in self.tokens.values() if t.user_id == user_id and t.purpose == purpose), default=None)

    def invalidate_tokens(self, user_id, purpose=None):
        for t in self.tokens.values():
            if t.user_id == user_id and (purpose is None or t.purpose == purpose):
                t.consumed_at = utcnow()

    def revoke_sessions(self, user_id, except_id=None, session_id=None):
        for s in self.session_rows.values():
            if s.user_id == user_id and s.id != except_id and (session_id is None or s.id == session_id):
                s.revoked_at = utcnow()

    def save(self, *rows):
        for row in rows:
            if isinstance(row, UserSession):
                self.session_rows[row.id] = row
            elif isinstance(row, RefreshCredential):
                self.credentials[row.token_hash] = row
            elif isinstance(row, AccountToken):
                self.tokens[row.token_hash] = row

    def notify(self, user_id, event):
        self.notifications.append((user_id, event))

    def identity(self, **kwargs):
        return None


def authenticated_token(user):
    """Issue a real session claim backed by the current test repository."""
    from app.api.dependencies import get_user_repository
    from app.main import app
    now = utcnow()
    row = UserSession(id=str(uuid4()), user_id=user.id, created_at=now, last_seen_at=now,
                      expires_at=now + timedelta(hours=1), device_label="Test browser",
                      auth_method="password", remember_me=False)
    db = object_session(user)
    if db is not None:
        # SQL legacy fixtures model accounts migrated from Phases 1–10.
        if user.email_verified_at is None:
            user.email_verified_at = now
        db.add(row)
        db.commit()
    else:
        app.dependency_overrides[get_user_repository]().identity_repository().save(row)
    return create_access_token(user.id, user.role, session_id=row.id)
