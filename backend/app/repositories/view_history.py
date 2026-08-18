from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.enums import EngagementSort, ResourceStatus, UserRole
from app.core.exceptions import EngagementPersistenceError
from app.models.resource import Resource
from app.models.resource_view_history import ResourceViewHistory
from app.models.user import User
from app.schemas.engagement import EngagementQuery


@dataclass(frozen=True)
class ViewHistoryEntry:
    id: int
    viewed_at: datetime
    available: bool
    resource: Resource | None


class ViewHistoryRepository(Protocol):
    def record_if_not_recent(
        self, view: ResourceViewHistory, cutoff: datetime
    ) -> tuple[ResourceViewHistory, bool]: ...
    def list_for_user(
        self, user: User, query: EngagementQuery
    ) -> tuple[list[ViewHistoryEntry], int]: ...


class SQLAlchemyViewHistoryRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def _loading_options() -> tuple[object, ...]:
        return (
            joinedload(ResourceViewHistory.resource).joinedload(Resource.category),
            joinedload(ResourceViewHistory.resource).joinedload(Resource.subject),
            joinedload(ResourceViewHistory.resource).joinedload(Resource.uploader),
        )

    @staticmethod
    def _visible(resource: Resource, user: User) -> bool:
        if resource.status == ResourceStatus.APPROVED:
            return True
        if user.role == UserRole.ADMIN:
            return True
        return user.role == UserRole.LECTURER and resource.uploader_id == user.id

    @staticmethod
    def _visibility_condition(user: User) -> object:
        if user.role == UserRole.ADMIN:
            return Resource.id.is_not(None)
        if user.role == UserRole.LECTURER:
            return (Resource.status == ResourceStatus.APPROVED) | (
                Resource.uploader_id == user.id
            )
        return Resource.status == ResourceStatus.APPROVED

    def record_if_not_recent(
        self, view: ResourceViewHistory, cutoff: datetime
    ) -> tuple[ResourceViewHistory, bool]:
        latest = self.db.scalar(
            select(ResourceViewHistory)
            .where(
                ResourceViewHistory.user_id == view.user_id,
                ResourceViewHistory.resource_id == view.resource_id,
            )
            .order_by(
                ResourceViewHistory.viewed_at.desc(),
                ResourceViewHistory.id.desc(),
            )
            .limit(1)
        )
        if latest is not None and latest.viewed_at >= cutoff:
            return latest, False
        self.db.add(view)
        try:
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise EngagementPersistenceError(
                "The resource view could not be recorded."
            ) from exc
        self.db.refresh(view)
        return view, True

    def list_for_user(
        self, user: User, query: EngagementQuery
    ) -> tuple[list[ViewHistoryEntry], int]:
        conditions = [ResourceViewHistory.user_id == user.id]
        if query.search:
            escaped = (
                query.search.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            conditions.extend(
                [
                    self._visibility_condition(user),
                    Resource.title.ilike(f"%{escaped}%", escape="\\"),
                ]
            )
        total = self.db.scalar(
            select(func.count(ResourceViewHistory.id))
            .join(ResourceViewHistory.resource)
            .where(*conditions)
        ) or 0
        direction = (
            ResourceViewHistory.viewed_at.desc()
            if query.sort == EngagementSort.NEWEST
            else ResourceViewHistory.viewed_at.asc()
        )
        statement = (
            select(ResourceViewHistory)
            .join(ResourceViewHistory.resource)
            .options(*self._loading_options())
            .where(*conditions)
            .order_by(
                direction,
                ResourceViewHistory.id.desc()
                if query.sort == EngagementSort.NEWEST
                else ResourceViewHistory.id.asc(),
            )
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        rows = list(self.db.scalars(statement))
        return (
            [
                ViewHistoryEntry(
                    id=row.id,
                    viewed_at=row.viewed_at,
                    available=self._visible(row.resource, user),
                    resource=row.resource if self._visible(row.resource, user) else None,
                )
                for row in rows
            ],
            total,
        )
