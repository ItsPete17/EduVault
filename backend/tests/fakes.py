from __future__ import annotations

from datetime import datetime, timezone

from app.core.enums import (
    DownloadHistorySort,
    EngagementSort,
    ResourceSort,
    ResourceStatus,
    UserRole,
)
from app.core.exceptions import (
    ConflictError,
    DownloadHistoryPersistenceError,
    DuplicateEmailError,
    ResourceFilePersistenceError,
    ReviewPersistenceError,
)
from app.models.category import Category
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.resource_view_history import ResourceViewHistory
from app.models.resource_review import ResourceReview
from app.models.saved_resource import SavedResource
from app.models.subject import Subject
from app.models.user import User
from app.schemas.resource import ResourceListQuery
from app.schemas.download_history import DownloadHistoryQuery
from app.schemas.engagement import EngagementQuery
from app.schemas.review import ReviewQueueQuery
from app.repositories.resource import ResourceQueueEntry
from app.repositories.analytics import (
    PersonalMetrics,
    RankedResource,
    ResourceEngagementMetrics,
)
from app.repositories.view_history import ViewHistoryEntry
from app.services.resource_access import can_access_resource


class InMemoryUserRepository:
    """Test double for authentication tests; it never opens a database connection."""

    def __init__(self) -> None:
        self.users: dict[int, User] = {}
        self.next_id = 1
        from tests.identity_helpers import MemoryIdentityRepository
        self.identity = MemoryIdentityRepository(self)

    def identity_repository(self):
        return self.identity

    def get_session(self, session_id):
        return self.identity.session(session_id)

    def get_by_id(self, user_id: int) -> User | None:
        return self.users.get(user_id)

    def get_by_email(self, email: str) -> User | None:
        return next((user for user in self.users.values() if user.email == email), None)

    def create(self, user: User) -> User:
        if self.get_by_email(user.email) is not None:
            raise DuplicateEmailError
        now = datetime.now(timezone.utc)
        # Legacy fixtures represent pre-migration (verified) accounts. Registration
        # explicitly sets None and is deliberately not auto-verified here.
        if "email_verified_at" not in user.__dict__:
            user.email_verified_at = now
        user.id = self.next_id
        user.created_at = now
        user.updated_at = now
        self.next_id += 1
        self.users[user.id] = user
        return user


class InMemoryCatalogRepository:
    """Catalog test double with the same normalization contracts as PostgreSQL queries."""

    def __init__(self) -> None:
        self.categories: dict[int, Category] = {}
        self.subjects: dict[int, Subject] = {}
        self.next_category_id = 1
        self.next_subject_id = 1
        self.used_category_ids: set[int] = set()
        self.used_subject_ids: set[int] = set()

    def list_categories(self) -> list[Category]:
        return sorted(self.categories.values(), key=lambda item: item.name.casefold())

    def get_category(self, category_id: int) -> Category | None:
        return self.categories.get(category_id)

    def find_category_by_name(self, name: str) -> Category | None:
        return next(
            (item for item in self.categories.values() if item.name.casefold() == name.casefold()),
            None,
        )

    def find_category_by_slug(self, slug: str) -> Category | None:
        return next((item for item in self.categories.values() if item.slug == slug), None)

    def create_category(self, category: Category) -> Category:
        category.id = self.next_category_id
        category.created_at = datetime.now(timezone.utc)
        self.next_category_id += 1
        self.categories[category.id] = category
        return category

    def save_category(self, category: Category) -> Category:
        self.categories[category.id] = category
        return category

    def category_in_use(self, category_id: int) -> bool:
        return category_id in self.used_category_ids

    def delete_category(self, category: Category) -> None:
        self.categories.pop(category.id, None)

    def list_subjects(self) -> list[Subject]:
        return sorted(self.subjects.values(), key=lambda item: item.name.casefold())

    def get_subject(self, subject_id: int) -> Subject | None:
        return self.subjects.get(subject_id)

    def find_subject_by_name(self, name: str) -> Subject | None:
        return next(
            (item for item in self.subjects.values() if item.name.casefold() == name.casefold()),
            None,
        )

    def find_subject_by_code(self, code: str) -> Subject | None:
        return next(
            (item for item in self.subjects.values() if item.code.casefold() == code.casefold()),
            None,
        )

    def create_subject(self, subject: Subject) -> Subject:
        subject.id = self.next_subject_id
        subject.created_at = datetime.now(timezone.utc)
        self.next_subject_id += 1
        self.subjects[subject.id] = subject
        return subject

    def save_subject(self, subject: Subject) -> Subject:
        self.subjects[subject.id] = subject
        return subject

    def subject_in_use(self, subject_id: int) -> bool:
        return subject_id in self.used_subject_ids

    def delete_subject(self, subject: Subject) -> None:
        self.subjects.pop(subject.id, None)


class InMemoryResourceRepository:
    """Resource query test double; production uses PostgreSQL through SQLAlchemy."""

    def __init__(self, users: InMemoryUserRepository, catalog: InMemoryCatalogRepository) -> None:
        self.users = users
        self.catalog = catalog
        self.resources: dict[int, Resource] = {}
        self.next_id = 1
        self.file_repository: InMemoryResourceFileRepository | None = None

    def get_by_id(self, resource_id: int, *, lock: bool = False) -> Resource | None:
        resource = self.resources.get(resource_id)
        return self._hydrate(resource) if resource else None

    def list_resources(
        self,
        query: ResourceListQuery,
        *,
        public_only: bool = False,
        uploader_id: int | None = None,
        viewer: User | None = None,
    ) -> tuple[list[Resource], int]:
        items = list(self.resources.values())
        if public_only:
            items = [item for item in items if can_access_resource(item, viewer, approved_only=True)]
        elif query.status is not None:
            items = [item for item in items if item.status == query.status]
        if uploader_id is not None:
            items = [item for item in items if item.uploader_id == uploader_id]
        if query.category_id is not None:
            items = [item for item in items if item.category_id == query.category_id]
        if query.subject_id is not None:
            items = [item for item in items if item.subject_id == query.subject_id]
        if query.search:
            search = query.search.casefold()
            items = [
                item
                for item in items
                if search in item.title.casefold()
                or search in (item.description or "").casefold()
            ]

        reverse = query.sort in {ResourceSort.NEWEST, ResourceSort.TITLE_DESC}
        if query.sort in {ResourceSort.TITLE_ASC, ResourceSort.TITLE_DESC}:
            items.sort(key=lambda item: (item.title.casefold(), item.id), reverse=reverse)
        else:
            items.sort(key=lambda item: (item.created_at, item.id), reverse=reverse)
        total = len(items)
        start = (query.page - 1) * query.size
        return [self._hydrate(item) for item in items[start : start + query.size]], total

    def create(self, resource: Resource) -> Resource:
        now = datetime.now(timezone.utc)
        resource.id = self.next_id
        resource.created_at = now
        resource.updated_at = now
        self.next_id += 1
        return self.save(resource)

    def save(self, resource: Resource) -> Resource:
        resource.updated_at = datetime.now(timezone.utc)
        self.resources[resource.id] = resource
        self.catalog.used_category_ids.add(resource.category_id)
        self.catalog.used_subject_ids.add(resource.subject_id)
        return self._hydrate(resource)

    def list_review_queue(
        self, query: ReviewQueueQuery
    ) -> tuple[list[ResourceQueueEntry], int]:
        items = [
            resource
            for resource in self.resources.values()
            if resource.status == ResourceStatus.PENDING
        ]
        if query.category_id is not None:
            items = [item for item in items if item.category_id == query.category_id]
        if query.subject_id is not None:
            items = [item for item in items if item.subject_id == query.subject_id]
        if query.uploader_id is not None:
            items = [item for item in items if item.uploader_id == query.uploader_id]
        if query.search:
            search = query.search.casefold()
            items = [
                item
                for item in items
                if search in item.title.casefold()
                or search in (item.description or "").casefold()
            ]

        reverse = query.sort in {ResourceSort.NEWEST, ResourceSort.TITLE_DESC}
        if query.sort in {ResourceSort.TITLE_ASC, ResourceSort.TITLE_DESC}:
            items.sort(key=lambda item: (item.title.casefold(), item.id), reverse=reverse)
        else:
            items.sort(key=lambda item: (item.updated_at, item.id), reverse=reverse)
        total = len(items)
        start = (query.page - 1) * query.size
        page = items[start : start + query.size]
        return [
            ResourceQueueEntry(
                resource=self._hydrate(item),
                attachment_count=self.file_repository.count_for_resource(item.id)
                if self.file_repository
                else 0,
            )
            for item in page
        ], total

    def status_counts(self, *, uploader_id: int | None = None) -> dict[ResourceStatus, int]:
        counts = {resource_status: 0 for resource_status in ResourceStatus}
        for resource in self.resources.values():
            if uploader_id is None or resource.uploader_id == uploader_id:
                counts[resource.status] += 1
        return counts

    def _hydrate(self, resource: Resource) -> Resource:
        resource.visibility = resource.visibility or "public"
        resource.category = self.catalog.categories[resource.category_id]
        resource.subject = self.catalog.subjects[resource.subject_id]
        resource.uploader = self.users.users[resource.uploader_id]
        return resource


class InMemoryResourceFileRepository:
    """Attachment test double that can simulate transactional failures."""

    def __init__(self, resources: InMemoryResourceRepository) -> None:
        self.resources = resources
        self.files: dict[int, ResourceFile] = {}
        self.next_id = 1
        self.fail_create = False
        self.fail_delete = False
        self.history_repository: InMemoryDownloadHistoryRepository | None = None
        resources.file_repository = self

    def list_for_resource(self, resource_id: int) -> list[ResourceFile]:
        return sorted(
            (item for item in self.files.values() if item.resource_id == resource_id),
            key=lambda item: (item.created_at, item.id),
        )

    def get_for_resource(self, resource_id: int, file_id: int) -> ResourceFile | None:
        attachment = self.files.get(file_id)
        if attachment is None or attachment.resource_id != resource_id:
            return None
        return attachment

    def count_for_resource(self, resource_id: int) -> int:
        return sum(item.resource_id == resource_id for item in self.files.values())

    def create(self, attachment: ResourceFile, resource: Resource) -> ResourceFile:
        if self.fail_create:
            raise ResourceFilePersistenceError("Simulated metadata failure")
        attachment.id = self.next_id
        attachment.created_at = datetime.now(timezone.utc)
        self.next_id += 1
        self.files[attachment.id] = attachment
        self.resources.save(resource)
        return attachment

    def delete(self, attachment: ResourceFile, resource: Resource) -> None:
        if self.fail_delete:
            raise ResourceFilePersistenceError("Simulated delete failure")
        self.files.pop(attachment.id, None)
        if self.history_repository:
            self.history_repository.attachment_deleted(attachment.id)
        self.resources.save(resource)


class InMemoryDownloadHistoryRepository:
    """Personal download-history test double with attachment deletion behavior."""

    def __init__(
        self,
        resources: InMemoryResourceRepository,
        files: InMemoryResourceFileRepository,
    ) -> None:
        self.resources = resources
        self.files = files
        self.history: dict[int, DownloadHistory] = {}
        self.next_id = 1
        self.fail_create = False
        files.history_repository = self

    def create(self, history: DownloadHistory) -> DownloadHistory:
        if self.fail_create:
            raise DownloadHistoryPersistenceError("Simulated history failure")
        history.id = self.next_id
        history.downloaded_at = datetime.now(timezone.utc)
        self.next_id += 1
        self.history[history.id] = history
        return self._hydrate(history)

    def list_for_user(
        self, user_id: int, query: DownloadHistoryQuery
    ) -> tuple[list[DownloadHistory], int]:
        items = [item for item in self.history.values() if item.user_id == user_id]
        if query.search:
            search = query.search.casefold()
            items = [
                item
                for item in items
                if search in (item.resource_title_snapshot or "").casefold()
                or search in (item.original_filename_snapshot or "").casefold()
            ]
        reverse = query.sort == DownloadHistorySort.NEWEST
        items.sort(
            key=lambda item: (item.downloaded_at, item.id),
            reverse=reverse,
        )
        total = len(items)
        start = (query.page - 1) * query.size
        return [self._hydrate(item) for item in items[start : start + query.size]], total

    def attachment_deleted(self, file_id: int) -> None:
        for item in self.history.values():
            if item.resource_file_id == file_id:
                item.resource_file_id = None
                item.file = None

    def _hydrate(self, history: DownloadHistory) -> DownloadHistory:
        history.user = self.resources.users.users[history.user_id]
        history.resource = self.resources.get_by_id(history.resource_id)
        history.file = self.files.files.get(history.resource_file_id)
        return history


class InMemorySavedResourceRepository:
    """Persistent saved-resource behavior without a database connection."""

    def __init__(self, resources: InMemoryResourceRepository) -> None:
        self.resources = resources
        self.saved: dict[int, SavedResource] = {}
        self.next_id = 1

    def get_for_user(self, user_id: int, resource_id: int) -> SavedResource | None:
        item = next(
            (
                saved
                for saved in self.saved.values()
                if saved.user_id == user_id and saved.resource_id == resource_id
            ),
            None,
        )
        return self._hydrate(item) if item else None

    def create(self, saved: SavedResource) -> SavedResource:
        if self.get_for_user(saved.user_id, saved.resource_id) is not None:
            raise ConflictError("This resource is already saved.")
        saved.id = self.next_id
        saved.created_at = datetime.now(timezone.utc)
        self.next_id += 1
        self.saved[saved.id] = saved
        return self._hydrate(saved)

    def delete(self, saved: SavedResource) -> None:
        self.saved.pop(saved.id, None)

    def list_for_user(
        self, user_id: int, query: EngagementQuery
    ) -> tuple[list[SavedResource], int]:
        items = [
            item
            for item in self.saved.values()
            if item.user_id == user_id
            and self.resources.get_by_id(item.resource_id).status
            == ResourceStatus.APPROVED
        ]
        if query.search:
            search = query.search.casefold()
            items = [
                item
                for item in items
                if search in self.resources.get_by_id(item.resource_id).title.casefold()
            ]
        items.sort(
            key=lambda item: (item.created_at, item.id),
            reverse=query.sort == EngagementSort.NEWEST,
        )
        total = len(items)
        start = (query.page - 1) * query.size
        return [self._hydrate(item) for item in items[start : start + query.size]], total

    def saved_resource_ids(self, user_id: int, resource_ids: list[int]) -> list[int]:
        allowed = set(resource_ids)
        return sorted(
            item.resource_id
            for item in self.saved.values()
            if item.user_id == user_id
            and item.resource_id in allowed
            and self.resources.get_by_id(item.resource_id).status
            == ResourceStatus.APPROVED
        )

    def _hydrate(self, saved: SavedResource) -> SavedResource:
        saved.user = self.resources.users.users[saved.user_id]
        saved.resource = self.resources.get_by_id(saved.resource_id)
        return saved


class InMemoryViewHistoryRepository:
    """Resource-view events with the same visibility and suppression rules."""

    def __init__(self, resources: InMemoryResourceRepository) -> None:
        self.resources = resources
        self.views: dict[int, ResourceViewHistory] = {}
        self.next_id = 1

    def record_if_not_recent(
        self, view: ResourceViewHistory, cutoff: datetime
    ) -> tuple[ResourceViewHistory, bool]:
        previous = sorted(
            (
                item
                for item in self.views.values()
                if item.user_id == view.user_id and item.resource_id == view.resource_id
            ),
            key=lambda item: (item.viewed_at, item.id),
            reverse=True,
        )
        if previous and previous[0].viewed_at >= cutoff:
            return previous[0], False
        view.id = self.next_id
        self.next_id += 1
        self.views[view.id] = view
        return view, True

    @staticmethod
    def _visible(resource: Resource, user: User) -> bool:
        if resource.status == ResourceStatus.APPROVED:
            return True
        if user.role == UserRole.ADMIN:
            return True
        return user.role == UserRole.LECTURER and resource.uploader_id == user.id

    def list_for_user(
        self, user: User, query: EngagementQuery
    ) -> tuple[list[ViewHistoryEntry], int]:
        items = [item for item in self.views.values() if item.user_id == user.id]
        if query.search:
            search = query.search.casefold()
            items = [
                item
                for item in items
                if self._visible(self.resources.get_by_id(item.resource_id), user)
                and search
                in self.resources.get_by_id(item.resource_id).title.casefold()
            ]
        items.sort(
            key=lambda item: (item.viewed_at, item.id),
            reverse=query.sort == EngagementSort.NEWEST,
        )
        total = len(items)
        start = (query.page - 1) * query.size
        page = items[start : start + query.size]
        result = []
        for item in page:
            resource = self.resources.get_by_id(item.resource_id)
            available = self._visible(resource, user)
            result.append(
                ViewHistoryEntry(
                    id=item.id,
                    viewed_at=item.viewed_at,
                    available=available,
                    resource=resource if available else None,
                )
            )
        return result, total


class InMemoryAnalyticsRepository:
    """Aggregate-only analytics test double matching PostgreSQL semantics."""

    def __init__(
        self,
        users: InMemoryUserRepository,
        resources: InMemoryResourceRepository,
        saved: InMemorySavedResourceRepository,
        views: InMemoryViewHistoryRepository,
        downloads: InMemoryDownloadHistoryRepository,
    ) -> None:
        self.users = users
        self.resources = resources
        self.saved = saved
        self.views = views
        self.downloads = downloads

    def personal(self, user_id: int, month_start: datetime) -> PersonalMetrics:
        saved_count = sum(
            item.user_id == user_id
            and self.resources.get_by_id(item.resource_id).status
            == ResourceStatus.APPROVED
            for item in self.saved.saved.values()
        )
        downloads = [
            item for item in self.downloads.history.values() if item.user_id == user_id
        ]
        views = [item for item in self.views.views.values() if item.user_id == user_id]
        return PersonalMetrics(
            saved_resources=saved_count,
            total_downloads=len(downloads),
            downloads_this_month=sum(
                item.downloaded_at >= month_start for item in downloads
            ),
            total_views=len(views),
            views_this_month=sum(item.viewed_at >= month_start for item in views),
        )

    def _event_items(
        self,
        items: list[DownloadHistory] | list[ResourceViewHistory],
        uploader_id: int | None,
    ) -> list[DownloadHistory] | list[ResourceViewHistory]:
        if uploader_id is None:
            return items
        return [
            item
            for item in items
            if self.resources.get_by_id(item.resource_id).uploader_id == uploader_id
        ]

    def _top(
        self,
        items: list[DownloadHistory] | list[ResourceViewHistory],
        *,
        uploader_id: int | None,
        approved_only: bool,
    ) -> list[RankedResource]:
        counts: dict[int, int] = {}
        for item in self._event_items(items, uploader_id):
            resource = self.resources.get_by_id(item.resource_id)
            if approved_only and resource.status != ResourceStatus.APPROVED:
                continue
            counts[resource.id] = counts.get(resource.id, 0) + 1
        ranked = [
            RankedResource(
                id=resource_id,
                title=self.resources.get_by_id(resource_id).title,
                status=self.resources.get_by_id(resource_id).status,
                count=count,
            )
            for resource_id, count in counts.items()
        ]
        return sorted(ranked, key=lambda item: (-item.count, item.title.casefold(), item.id))[:5]

    def resource_engagement(
        self,
        month_start: datetime,
        *,
        uploader_id: int | None = None,
        approved_top_only: bool = False,
    ) -> ResourceEngagementMetrics:
        resources = [
            resource
            for resource in self.resources.resources.values()
            if uploader_id is None or resource.uploader_id == uploader_id
        ]
        counts = {status: 0 for status in ResourceStatus}
        for resource in resources:
            counts[resource.status] += 1
        downloads = list(
            self._event_items(list(self.downloads.history.values()), uploader_id)
        )
        views = list(self._event_items(list(self.views.views.values()), uploader_id))
        return ResourceEngagementMetrics(
            status_counts=counts,
            total_downloads=len(downloads),
            downloads_this_month=sum(
                item.downloaded_at >= month_start for item in downloads
            ),
            total_views=len(views),
            views_this_month=sum(item.viewed_at >= month_start for item in views),
            top_downloaded=self._top(
                downloads,
                uploader_id=None,
                approved_only=approved_top_only,
            ),
            top_viewed=self._top(
                views,
                uploader_id=None,
                approved_only=approved_top_only,
            ),
        )

    def account_counts(self) -> dict[UserRole, int]:
        counts = {role: 0 for role in UserRole}
        for user in self.users.users.values():
            counts[user.role] += 1
        return counts


class InMemoryReviewRepository:
    """Immutable review-history test double with failure simulation."""

    def __init__(self, resources: InMemoryResourceRepository) -> None:
        self.resources = resources
        self.reviews: dict[int, ResourceReview] = {}
        self.next_id = 1
        self.fail_save = False

    def get_resource_for_update(self, resource_id: int) -> Resource | None:
        return self.resources.get_by_id(resource_id)

    def list_for_resource(self, resource_id: int) -> list[ResourceReview]:
        return sorted(
            (item for item in self.reviews.values() if item.resource_id == resource_id),
            key=lambda item: (item.created_at, item.id),
            reverse=True,
        )

    def save_decision(
        self, resource: Resource, review: ResourceReview
    ) -> ResourceReview:
        if self.fail_save:
            raise ReviewPersistenceError("Simulated audit persistence failure")
        review.id = self.next_id
        review.created_at = datetime.now(timezone.utc)
        review.reviewer = self.resources.users.users[review.reviewer_id]
        self.next_id += 1
        self.reviews[review.id] = review
        self.resources.save(resource)
        return review
