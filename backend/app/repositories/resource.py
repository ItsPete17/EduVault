from typing import Protocol

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.enums import ResourceSort, ResourceStatus
from app.core.exceptions import ConflictError
from app.models.resource import Resource
from app.schemas.resource import ResourceListQuery


class ResourceRepository(Protocol):
    def get_by_id(self, resource_id: int) -> Resource | None: ...
    def list_resources(
        self,
        query: ResourceListQuery,
        *,
        public_only: bool = False,
        uploader_id: int | None = None,
    ) -> tuple[list[Resource], int]: ...
    def create(self, resource: Resource) -> Resource: ...
    def save(self, resource: Resource) -> Resource: ...


class SQLAlchemyResourceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def _loading_options() -> tuple[object, ...]:
        return (
            joinedload(Resource.category),
            joinedload(Resource.subject),
            joinedload(Resource.uploader),
        )

    def get_by_id(self, resource_id: int) -> Resource | None:
        return self.db.scalar(
            select(Resource)
            .options(*self._loading_options())
            .where(Resource.id == resource_id)
        )

    def list_resources(
        self,
        query: ResourceListQuery,
        *,
        public_only: bool = False,
        uploader_id: int | None = None,
    ) -> tuple[list[Resource], int]:
        conditions = []
        if public_only:
            conditions.append(Resource.status == ResourceStatus.APPROVED)
        elif query.status is not None:
            conditions.append(Resource.status == query.status)
        if uploader_id is not None:
            conditions.append(Resource.uploader_id == uploader_id)
        if query.category_id is not None:
            conditions.append(Resource.category_id == query.category_id)
        if query.subject_id is not None:
            conditions.append(Resource.subject_id == query.subject_id)
        if query.search:
            escaped = (
                query.search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            )
            pattern = f"%{escaped}%"
            conditions.append(
                or_(
                    Resource.title.ilike(pattern, escape="\\"),
                    Resource.description.ilike(pattern, escape="\\"),
                )
            )

        total = self.db.scalar(select(func.count(Resource.id)).where(*conditions)) or 0
        order_by = {
            ResourceSort.NEWEST: (Resource.created_at.desc(), Resource.id.desc()),
            ResourceSort.OLDEST: (Resource.created_at.asc(), Resource.id.asc()),
            ResourceSort.TITLE_ASC: (func.lower(Resource.title).asc(), Resource.id.asc()),
            ResourceSort.TITLE_DESC: (func.lower(Resource.title).desc(), Resource.id.desc()),
        }[query.sort]
        statement = (
            select(Resource)
            .options(*self._loading_options())
            .where(*conditions)
            .order_by(*order_by)
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        return list(self.db.scalars(statement)), total

    def create(self, resource: Resource) -> Resource:
        return self._save(resource)

    def save(self, resource: Resource) -> Resource:
        return self._save(resource)

    def _save(self, resource: Resource) -> Resource:
        self.db.add(resource)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError("The selected category or subject is no longer available") from exc
        self.db.refresh(resource)
        return self.get_by_id(resource.id) or resource
