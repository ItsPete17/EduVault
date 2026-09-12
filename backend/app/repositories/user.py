from typing import Protocol

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import DuplicateEmailError
from app.models.user import User


class UserRepository(Protocol):
    def identity_repository(self): ...
    def get_session(self, session_id: str): ...
    def get_by_id(self, user_id: int) -> User | None: ...

    def get_by_email(self, email: str) -> User | None: ...

    def create(self, user: User) -> User: ...


class SQLAlchemyUserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def identity_repository(self):
        from app.repositories.identity import IdentityRepository
        return IdentityRepository(self.db)

    def get_session(self, session_id):
        return self.identity_repository().session(session_id)

    def get_by_id(self, user_id: int) -> User | None:
        return self.db.scalar(select(User).where(User.id == user_id).execution_options(populate_existing=True))

    def get_by_email(self, email: str) -> User | None:
        return self.db.scalar(select(User).where(User.email == email))

    def create(self, user: User) -> User:
        self.db.add(user)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise DuplicateEmailError from exc
        self.db.refresh(user)
        return user
