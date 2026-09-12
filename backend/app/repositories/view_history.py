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
from app.services.resource_access import can_access_resource, resource_access_condition, accessible_resource_ids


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
        return can_access_resource(resource, user)

    @staticmethod
    def _visibility_condition(user: User) -> object:
        return resource_access_condition(user)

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
        accessible = accessible_resource_ids((row.resource for row in rows), user)
        return (
            [
                ViewHistoryEntry(
                    id=row.id,
                    viewed_at=row.viewed_at,
                    available=row.resource_id in accessible,
                    resource=row.resource if row.resource_id in accessible else None,
                )
                for row in rows
            ],
            total,
        )
