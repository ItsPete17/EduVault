from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.enums import ResourceSort, ResourceStatus, UserRole
from app.core.exceptions import ConflictError, ForbiddenError
from app.models.user import User
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.course import Course, ResourceCourse
from app.services.resource_access import course_access_condition, resource_access_condition
from app.schemas.resource import ResourceListQuery
from app.schemas.review import ReviewQueueQuery


@dataclass(frozen=True)
class ResourceQueueEntry:
    resource: Resource
    attachment_count: int


class ResourceRepository(Protocol):
    def get_by_id(self, resource_id: int, *, lock: bool = False) -> Resource | None: ...
    def list_resources(
        self,
        query: ResourceListQuery,
        *,
        public_only: bool = False,
        uploader_id: int | None = None,
        viewer: User | None = None,
    ) -> tuple[list[Resource], int]: ...
    def create(self, resource: Resource) -> Resource: ...
    def save(self, resource: Resource) -> Resource: ...
    def set_audience(self, resource: Resource, user: User, visibility: str, course_ids: list[int] | None) -> bool: ...
    def list_review_queue(
        self, query: ReviewQueueQuery
    ) -> tuple[list[ResourceQueueEntry], int]: ...
    def status_counts(self, *, uploader_id: int | None = None) -> dict[ResourceStatus, int]: ...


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

    def get_by_id(self, resource_id: int, *, lock: bool = False) -> Resource | None:
        statement = (select(Resource)
            .options(*self._loading_options())
            .where(Resource.id == resource_id)
            .execution_options(populate_existing=True)
        )
        if lock:
            statement = statement.with_for_update(of=Resource)
        return self.db.scalar(statement)

    @staticmethod
    def _search_condition(search: str | None) -> object | None:
        if not search:
            return None
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        return or_(
            Resource.title.ilike(pattern, escape="\\"),
            Resource.description.ilike(pattern, escape="\\"),
        )

    @staticmethod
    def _order_by(sort: ResourceSort, *, use_updated_at: bool = False) -> tuple[object, ...]:
        recency = Resource.updated_at if use_updated_at else Resource.created_at
        return {
            ResourceSort.NEWEST: (recency.desc(), Resource.id.desc()),
            ResourceSort.OLDEST: (recency.asc(), Resource.id.asc()),
            ResourceSort.TITLE_ASC: (func.lower(Resource.title).asc(), Resource.id.asc()),
            ResourceSort.TITLE_DESC: (func.lower(Resource.title).desc(), Resource.id.desc()),
        }[sort]

    def list_resources(
        self,
        query: ResourceListQuery,
        *,
        public_only: bool = False,
        uploader_id: int | None = None,
        viewer: User | None = None,
    ) -> tuple[list[Resource], int]:
        conditions = []
        if public_only:
            conditions.append(resource_access_condition(viewer, approved_only=True))
        elif query.status is not None:
            conditions.append(Resource.status == query.status)
        if uploader_id is not None:
            conditions.append(Resource.uploader_id == uploader_id)
        if query.visibility is not None:
            conditions.append(Resource.visibility == query.visibility)
        if query.course_id is not None:
            conditions.append(select(ResourceCourse.resource_id).where(
                ResourceCourse.resource_id == Resource.id,
                ResourceCourse.course_id == query.course_id,
                course_access_condition(viewer, ResourceCourse.course_id),
            ).exists())
        if query.category_id is not None:
            conditions.append(Resource.category_id == query.category_id)
        if query.subject_id is not None:
            conditions.append(Resource.subject_id == query.subject_id)
        search_condition = self._search_condition(query.search)
        if search_condition is not None:
            conditions.append(search_condition)

        total = self.db.scalar(select(func.count(Resource.id)).where(*conditions)) or 0
        order_by = self._order_by(query.sort)
        statement = (
            select(Resource)
            .options(*self._loading_options())
            .where(*conditions)
            .order_by(*order_by)
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        return list(self.db.scalars(statement)), total

    def list_review_queue(
        self, query: ReviewQueueQuery
    ) -> tuple[list[ResourceQueueEntry], int]:
        conditions = [Resource.status == ResourceStatus.PENDING]
        if query.category_id is not None:
            conditions.append(Resource.category_id == query.category_id)
        if query.subject_id is not None:
            conditions.append(Resource.subject_id == query.subject_id)
        if query.uploader_id is not None:
            conditions.append(Resource.uploader_id == query.uploader_id)
        search_condition = self._search_condition(query.search)
        if search_condition is not None:
            conditions.append(search_condition)

        total = self.db.scalar(select(func.count(Resource.id)).where(*conditions)) or 0
        file_counts = (
            select(
                ResourceFile.resource_id.label("resource_id"),
                func.count(ResourceFile.id).label("attachment_count"),
            )
            .group_by(ResourceFile.resource_id)
            .subquery()
        )
        statement = (
            select(
                Resource,
                func.coalesce(file_counts.c.attachment_count, 0),
            )
            .options(*self._loading_options())
            .outerjoin(file_counts, file_counts.c.resource_id == Resource.id)
            .where(*conditions)
            .order_by(*self._order_by(query.sort, use_updated_at=True))
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        return (
            [
                ResourceQueueEntry(resource=row[0], attachment_count=int(row[1]))
                for row in self.db.execute(statement).all()
            ],
            total,
        )

    def status_counts(self, *, uploader_id: int | None = None) -> dict[ResourceStatus, int]:
        conditions = []
        if uploader_id is not None:
            conditions.append(Resource.uploader_id == uploader_id)
        rows = self.db.execute(
            select(Resource.status, func.count(Resource.id))
            .where(*conditions)
            .group_by(Resource.status)
        ).all()
        counts = {resource_status: 0 for resource_status in ResourceStatus}
        for resource_status, count in rows:
            counts[resource_status] = int(count)
        return counts

    def set_audience(self, resource: Resource, user: User, visibility: str, course_ids: list[int] | None) -> bool:
        previous = sorted(course.id for course in resource.courses)
        ids = sorted(set(course_ids if course_ids is not None else previous))
        if visibility == "public":
            if course_ids:
                raise ConflictError("Public resources cannot have private course associations")
            ids = []
        elif not ids:
            raise ConflictError("Course-only resources require at least one course")
        courses = list(self.db.scalars(select(Course).where(Course.id.in_(ids)).order_by(Course.id).with_for_update()))
        if len(courses) != len(ids):
            raise ConflictError("One or more courses are unavailable")
        if user.role != UserRole.ADMIN:
            allowed = set(self.db.scalars(select(Course.id).where(Course.id.in_(ids), Course.status == "active", course_access_condition(user))))
            if allowed != set(ids):
                raise ForbiddenError("Only active courses you teach may receive this resource")
        changed = (resource.visibility or "public") != visibility or previous != ids
        resource.visibility = visibility
        resource.courses = courses
        return changed

    def create(self, resource: Resource) -> Resource:
        # Serialize creation against account demotion/deactivation. Re-read role
        # under the same user lock used by account administration.
        with self.db.no_autoflush:
            uploader = self.db.scalar(select(User).where(User.id == resource.uploader_id)
                                      .with_for_update().execution_options(populate_existing=True))
        if uploader is None or not uploader.is_active or uploader.role not in {UserRole.LECTURER, UserRole.ADMIN}:
            raise ForbiddenError("This account can no longer create resources")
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
