from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.enums import EngagementSort, ResourceStatus
from app.core.exceptions import ConflictError, EngagementPersistenceError
from app.models.resource import Resource
from app.models.saved_resource import SavedResource
from app.models.user import User
from app.services.resource_access import resource_access_condition
from app.schemas.engagement import EngagementQuery


class SavedResourceRepository(Protocol):
    def get_for_user(self, user_id: int, resource_id: int) -> SavedResource | None: ...
    def create(self, saved: SavedResource) -> SavedResource: ...
    def delete(self, saved: SavedResource) -> None: ...
    def list_for_user(
        self, user_id: int, query: EngagementQuery
    ) -> tuple[list[SavedResource], int]: ...
    def saved_resource_ids(self, user_id: int, resource_ids: list[int]) -> list[int]: ...


class SQLAlchemySavedResourceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def _loading_options() -> tuple[object, ...]:
        return (
            joinedload(SavedResource.resource).joinedload(Resource.category),
            joinedload(SavedResource.resource).joinedload(Resource.subject),
            joinedload(SavedResource.resource).joinedload(Resource.uploader),
        )

    def get_for_user(self, user_id: int, resource_id: int) -> SavedResource | None:
        return self.db.scalar(
            select(SavedResource)
            .options(*self._loading_options())
            .where(
                SavedResource.user_id == user_id,
                SavedResource.resource_id == resource_id,
            )
        )

    def create(self, saved: SavedResource) -> SavedResource:
        self.db.add(saved)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError("This resource is already saved.") from exc
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise EngagementPersistenceError(
                "The saved resource could not be recorded."
            ) from exc
        self.db.refresh(saved)
        return self.get_for_user(saved.user_id, saved.resource_id) or saved

    def delete(self, saved: SavedResource) -> None:
        self.db.delete(saved)
        try:
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise EngagementPersistenceError(
                "The saved resource could not be removed."
            ) from exc

    def list_for_user(
        self, user_id: int, query: EngagementQuery
    ) -> tuple[list[SavedResource], int]:
        conditions = [
            SavedResource.user_id == user_id,
            resource_access_condition(self.db.get(User, user_id), approved_only=True),
        ]
        if query.search:
            escaped = (
                query.search.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            conditions.append(Resource.title.ilike(f"%{escaped}%", escape="\\"))
        total = self.db.scalar(
            select(func.count(SavedResource.id))
            .join(SavedResource.resource)
            .where(*conditions)
        ) or 0
        direction = (
            SavedResource.created_at.desc()
            if query.sort == EngagementSort.NEWEST
            else SavedResource.created_at.asc()
        )
        statement = (
            select(SavedResource)
            .join(SavedResource.resource)
            .options(*self._loading_options())
            .where(*conditions)
            .order_by(
                direction,
                SavedResource.id.desc()
                if query.sort == EngagementSort.NEWEST
                else SavedResource.id.asc(),
            )
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        return list(self.db.scalars(statement)), total

    def saved_resource_ids(self, user_id: int, resource_ids: list[int]) -> list[int]:
        if not resource_ids:
            return []
        return list(
            self.db.scalars(
                select(SavedResource.resource_id)
                .join(SavedResource.resource)
                .where(
                    SavedResource.user_id == user_id,
                    SavedResource.resource_id.in_(resource_ids),
                    resource_access_condition(self.db.get(User, user_id), approved_only=True),
                )
                .order_by(SavedResource.resource_id)
            )
        )
