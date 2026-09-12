from typing import Protocol

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.resource import Resource
from app.models.user import User
from app.models.course import CourseEnrollment, CourseInstructor
from app.schemas.admin_user import AdminUserQuery, AdminUserRead
from app.schemas.user import UserRead


def account_read(user: User, count: int) -> AdminUserRead:
    return AdminUserRead(**UserRead.model_validate(user).model_dump(), owned_resource_count=count)


class AdminUserRepository(Protocol):
    def list_users(self, query: AdminUserQuery) -> tuple[list[AdminUserRead], int]: ...
    def get(self, user_id: int, *, lock: bool = False) -> User | None: ...
    def owned_count(self, user_id: int) -> int: ...
    def course_role_conflict(self, user_id: int, new_role: str) -> bool: ...
    def save(self, user: User) -> User: ...


class SQLAlchemyAdminUserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_users(self, query: AdminUserQuery) -> tuple[list[AdminUserRead], int]:
        conditions = []
        if query.role is not None:
            conditions.append(User.role == query.role)
        if query.is_active is not None:
            conditions.append(User.is_active == query.is_active)
        if query.search:
            escaped = query.search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            pattern = f"%{escaped}%"
            conditions.append(or_(User.full_name.ilike(pattern, escape="\\"), User.email.ilike(pattern, escape="\\")))
        total = self.db.scalar(select(func.count(User.id)).where(*conditions)) or 0
        counts = (
            select(Resource.uploader_id, func.count(Resource.id).label("owned"))
            .group_by(Resource.uploader_id)
            .subquery()
        )
        order = (func.lower(User.full_name), User.id) if query.sort == "name" else (User.created_at.desc(), User.id.desc())
        rows = self.db.execute(
            select(User, func.coalesce(counts.c.owned, 0))
            .outerjoin(counts, counts.c.uploader_id == User.id)
            .where(*conditions).order_by(*order)
            .offset((query.page - 1) * query.size).limit(query.size)
        ).all()
        return [account_read(user, count) for user, count in rows], total

    def get(self, user_id: int, *, lock: bool = False) -> User | None:
        statement = select(User).where(User.id == user_id).execution_options(populate_existing=True)
        if lock:
            statement = statement.with_for_update()
        return self.db.scalar(statement)

    def owned_count(self, user_id: int) -> int:
        return self.db.scalar(select(func.count(Resource.id)).where(Resource.uploader_id == user_id)) or 0

    def course_role_conflict(self, user_id: int, new_role: str) -> bool:
        if new_role == "student":
            return bool(self.db.scalar(select(CourseInstructor.id).where(
                CourseInstructor.user_id == user_id, CourseInstructor.is_active.is_(True)).limit(1)))
        return bool(self.db.scalar(select(CourseEnrollment.id).where(
            CourseEnrollment.user_id == user_id, CourseEnrollment.status.in_(["active", "pending"])).limit(1)))

    def save(self, user: User) -> User:
        try:
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        self.db.refresh(user)
        return user
