"""Account data access; all mutable security operations share the User row lock."""
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from app.core.exceptions import ConflictError
from app.core.identity_security import utcnow
from app.models.identity import AccountToken, ExternalIdentity, LecturerAccessRequest, OAuthAttempt, RefreshCredential, UserSession
from app.models.user import User
from app.repositories.course import search_pattern
from app.repositories.notification import notify_user
from app.core.enums import UserRole


class IdentityRepository:
    def __init__(self, db):
        self.db = db

    def save(self, *rows):
        try:
            self.db.add_all(rows)
            new_sessions = [row for row in rows if isinstance(row, UserSession) and row in self.db.new]
            if new_sessions:
                self.db.flush(new_sessions)
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            raise ConflictError("This account change conflicts with an existing record.") from None

    def create_google_user(self, user, subject):
        try:
            self.db.add(user)
            self.db.flush()
            self.db.add(ExternalIdentity(user_id=user.id, provider="google", subject=subject))
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            raise ConflictError("This Google identity cannot be connected. Sign in to your existing account first.") from None

    def lock_user(self, user_id):
        return self.db.scalar(select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))

    def user_by_email(self, email):
        return self.db.scalar(select(User).where(User.email == email))

    def session(self, sid, *, lock=False):
        query = select(UserSession).where(UserSession.id == sid).execution_options(populate_existing=True)
        return self.db.scalar(query.with_for_update() if lock else query)

    def sessions(self, user_id):
        return list(self.db.scalars(select(UserSession).where(UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None), UserSession.expires_at > utcnow())
            .order_by(UserSession.created_at.desc()).limit(100)))

    def revoke_sessions(self, user_id, *, except_id=None, session_id=None):
        conditions = [UserSession.user_id == user_id, UserSession.revoked_at.is_(None)]
        if except_id:
            conditions.append(UserSession.id != except_id)
        if session_id:
            conditions.append(UserSession.id == session_id)
        self.db.execute(update(UserSession).where(*conditions).values(revoked_at=utcnow()))

    def credential(self, digest, *, lock=False):
        query = select(RefreshCredential).where(RefreshCredential.token_hash == digest).execution_options(populate_existing=True)
        return self.db.scalar(query.with_for_update() if lock else query)

    def token(self, digest, *, lock=False):
        query = select(AccountToken).where(AccountToken.token_hash == digest).execution_options(populate_existing=True)
        return self.db.scalar(query.with_for_update() if lock else query)

    def invalidate_tokens(self, user_id, purpose=None):
        conditions = [AccountToken.user_id == user_id, AccountToken.consumed_at.is_(None)]
        if purpose:
            conditions.append(AccountToken.purpose == purpose)
        self.db.execute(update(AccountToken).where(*conditions).values(consumed_at=utcnow()))

    def latest_token(self, user_id, purpose):
        return self.db.scalar(select(AccountToken.created_at).where(AccountToken.user_id == user_id,
            AccountToken.purpose == purpose).order_by(AccountToken.created_at.desc()).limit(1))

    def notify(self, user_id, kind):
        notify_user(self.db, user_id, kind)

    def notify_admins(self):
        # One INSERT SELECT; no administrative roster exposed to the applicant.
        from app.repositories.notification import notify_selection
        recipients = select(User.id.label("user_id")).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        notify_selection(self.db, recipients, "lecturer_request_new")

    def identity(self, *, user_id=None, subject=None):
        condition = ExternalIdentity.user_id == user_id if user_id is not None else ExternalIdentity.subject == subject
        return self.db.scalar(select(ExternalIdentity).where(ExternalIdentity.provider == "google", condition))

    def remove_identity(self, identity):
        self.db.delete(identity)

    def attempt(self, digest, *, lock=False):
        query = select(OAuthAttempt).where(OAuthAttempt.state_hash == digest).execution_options(populate_existing=True)
        return self.db.scalar(query.with_for_update() if lock else query)

    def pending_request(self, user_id):
        return self.db.scalar(select(LecturerAccessRequest).where(LecturerAccessRequest.user_id == user_id,
            LecturerAccessRequest.status == "pending"))

    def request(self, request_id, *, lock=False):
        query = select(LecturerAccessRequest).where(LecturerAccessRequest.id == request_id).options(joinedload(LecturerAccessRequest.user)).execution_options(populate_existing=True)
        return self.db.scalar(query.with_for_update(of=LecturerAccessRequest) if lock else query)

    def requests(self, query, user_id=None):
        conditions = []
        if user_id is not None:
            conditions.append(LecturerAccessRequest.user_id == user_id)
        if query.status:
            conditions.append(LecturerAccessRequest.status == query.status)
        if query.search:
            pattern = search_pattern(query.search)
            conditions.append(or_(User.full_name.ilike(pattern, escape="\\"),
                                  User.email.ilike(pattern, escape="\\")))
        total = self.db.scalar(select(func.count(LecturerAccessRequest.id)).join(User,
            User.id == LecturerAccessRequest.user_id).where(*conditions)) or 0
        rows = list(self.db.scalars(select(LecturerAccessRequest).join(User, User.id == LecturerAccessRequest.user_id)
            .options(joinedload(LecturerAccessRequest.user)).where(*conditions)
            .order_by(LecturerAccessRequest.created_at.desc(), LecturerAccessRequest.id.desc())
            .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total
