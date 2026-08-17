from datetime import datetime, timezone

from app.core.exceptions import DuplicateEmailError
from app.models.user import User


class InMemoryUserRepository:
    """Test double for authentication tests; it never opens a database connection."""

    def __init__(self) -> None:
        self.users: dict[int, User] = {}
        self.next_id = 1

    def get_by_id(self, user_id: int) -> User | None:
        return self.users.get(user_id)

    def get_by_email(self, email: str) -> User | None:
        return next((user for user in self.users.values() if user.email == email), None)

    def create(self, user: User) -> User:
        if self.get_by_email(user.email) is not None:
            raise DuplicateEmailError
        now = datetime.now(timezone.utc)
        user.id = self.next_id
        user.created_at = now
        user.updated_at = now
        self.next_id += 1
        self.users[user.id] = user
        return user

