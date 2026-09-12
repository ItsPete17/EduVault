import logging

from app.core.enums import UserRole
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.user import User
from app.repositories.admin_user import AdminUserRepository, account_read
from app.schemas.admin_user import AdminUserQuery, AdminUserRead, AdminUserUpdate

logger = logging.getLogger(__name__)


def validate_role_change(users, user, new_role):
    if new_role == "student" and user.role == UserRole.LECTURER and users.owned_count(user.id):
        raise ConflictError("This lecturer owns resources (including archived resources). Resolve ownership before demotion; no automatic transfer is permitted.")
    if new_role != user.role and users.course_role_conflict(user.id, new_role):
        raise ConflictError("Resolve active teaching assignments or student enrollments before changing this account's role.")


class AdminUserService:
    def __init__(self, users: AdminUserRepository) -> None:
        self.users = users

    @staticmethod
    def require_admin(actor: User) -> None:
        if not actor.is_active or actor.role != UserRole.ADMIN:
            raise ForbiddenError("Only active administrators can manage accounts")

    def list_users(self, actor: User, query: AdminUserQuery) -> tuple[list[AdminUserRead], int]:
        self.require_admin(actor)
        return self.users.list_users(query)

    def get(self, actor: User, user_id: int) -> AdminUserRead:
        self.require_admin(actor)
        user = self.users.get(user_id)
        if user is None:
            raise NotFoundError("Account not found")
        return account_read(user, self.users.owned_count(user_id))

    def update(self, actor: User, user_id: int, data: AdminUserUpdate) -> AdminUserRead:
        self.require_admin(actor)
        user = self.users.get(user_id, lock=True)
        if user is None:
            raise NotFoundError("Account not found")
        if user.id == actor.id or user.role == UserRole.ADMIN:
            raise ConflictError("Administrator accounts are read-only here. Administrator creation remains CLI-controlled.")
        count = self.users.owned_count(user_id)
        if data.role == "student" and user.role == UserRole.LECTURER and count:
            raise ConflictError("This lecturer owns resources (including archived resources). Resolve ownership before demotion; no automatic transfer is permitted.")
        if data.role is not None:
            validate_role_change(self.users, user, data.role)
            user.role = UserRole(data.role)
        if data.is_active is not None:
            user.is_active = data.is_active
            if not user.is_active:
                self.users.invalidate_security(user.id)
        user = self.users.save(user)
        logger.info("Administrator updated an account", extra={"event": "account_updated", "user_id": actor.id, "target_user_id": user.id})
        return account_read(user, count)
