from datetime import datetime, timezone
import logging

from app.core.enums import ResourceStatus, ReviewDecision, UserRole
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ReviewPersistenceError,
    ReviewValidationError,
)
from app.models.resource_review import ResourceReview
from app.models.user import User
from app.repositories.resource import ResourceQueueEntry, ResourceRepository
from app.repositories.resource_file import ResourceFileRepository
from app.repositories.review import ReviewRepository
from app.schemas.catalog import CategorySummary, SubjectSummary
from app.schemas.resource import UploaderSummary
from app.schemas.review import (
    ResourceStatsRead,
    ReviewQueueItem,
    ReviewQueueQuery,
    ReviewRequest,
)


MIN_REJECTION_REASON_LENGTH = 10
logger = logging.getLogger(__name__)


class ReviewService:
    def __init__(
        self,
        resources: ResourceRepository,
        files: ResourceFileRepository,
        reviews: ReviewRepository,
    ) -> None:
        self.resources = resources
        self.files = files
        self.reviews = reviews

    def review(
        self, reviewer: User, resource_id: int, request: ReviewRequest
    ) -> ResourceReview:
        self._require_admin(reviewer)
        resource = self.reviews.get_resource_for_update(resource_id)
        if resource is None:
            raise NotFoundError("Resource not found.")
        if resource.status == ResourceStatus.ARCHIVED:
            raise ConflictError("Archived resources cannot be reviewed.")
        if resource.status != ResourceStatus.PENDING:
            raise ConflictError("This resource has already been reviewed.")

        reason = request.reason
        if request.decision == ReviewDecision.APPROVED:
            if self.files.count_for_resource(resource_id) < 1:
                raise ConflictError(
                    "This resource must contain at least one attachment before approval."
                )
            reason = None
        else:
            if reason is None:
                raise ReviewValidationError("A rejection reason is required.")
            if len(reason) < MIN_REJECTION_REASON_LENGTH:
                raise ReviewValidationError(
                    f"A rejection reason must contain at least {MIN_REJECTION_REASON_LENGTH} characters."
                )

        previous_state = (
            resource.status,
            resource.approved_by,
            resource.approved_at,
            resource.rejection_reason,
            resource.updated_at,
        )
        now = datetime.now(timezone.utc)
        if request.decision == ReviewDecision.APPROVED:
            resource.status = ResourceStatus.APPROVED
            resource.approved_by = reviewer.id
            resource.approved_at = now
            resource.rejection_reason = None
        else:
            resource.status = ResourceStatus.REJECTED
            resource.approved_by = None
            resource.approved_at = None
            resource.rejection_reason = reason
        resource.updated_at = now

        review = ResourceReview(
            resource_id=resource.id,
            reviewer_id=reviewer.id,
            reviewer=reviewer,
            decision=request.decision,
            reason=reason,
        )
        try:
            saved_review = self.reviews.save_decision(resource, review)
            logger.info(
                "Administrator recorded a resource review decision",
                extra={
                    "event": "resource_reviewed",
                    "user_id": reviewer.id,
                    "resource_id": resource.id,
                    "decision": request.decision.value,
                },
            )
            return saved_review
        except ReviewPersistenceError:
            (
                resource.status,
                resource.approved_by,
                resource.approved_at,
                resource.rejection_reason,
                resource.updated_at,
            ) = previous_state
            raise

    def history(self, viewer: User, resource_id: int) -> list[ResourceReview]:
        resource = self.resources.get_by_id(resource_id)
        if resource is None:
            raise NotFoundError("Resource not found.")
        if viewer.role != UserRole.ADMIN and not (
            viewer.role == UserRole.LECTURER and resource.uploader_id == viewer.id
        ):
            raise NotFoundError("Resource not found.")
        return self.reviews.list_for_resource(resource_id)

    def queue(
        self, viewer: User, query: ReviewQueueQuery
    ) -> tuple[list[ReviewQueueItem], int]:
        self._require_admin(viewer)
        entries, total = self.resources.list_review_queue(query)
        return [self._queue_item(entry) for entry in entries], total

    def stats(self, viewer: User) -> ResourceStatsRead:
        if viewer.role == UserRole.ADMIN:
            counts = self.resources.status_counts()
        elif viewer.role == UserRole.LECTURER:
            counts = self.resources.status_counts(uploader_id=viewer.id)
        else:
            raise ForbiddenError("You do not have permission to view resource statistics.")
        return ResourceStatsRead(
            pending=counts[ResourceStatus.PENDING],
            approved=counts[ResourceStatus.APPROVED],
            rejected=counts[ResourceStatus.REJECTED],
            archived=counts[ResourceStatus.ARCHIVED],
            total=sum(counts.values()),
        )

    @staticmethod
    def _queue_item(entry: ResourceQueueEntry) -> ReviewQueueItem:
        resource = entry.resource
        return ReviewQueueItem(
            id=resource.id,
            title=resource.title,
            description=resource.description,
            status=resource.status,
            category=CategorySummary.model_validate(resource.category),
            subject=SubjectSummary.model_validate(resource.subject),
            uploader=UploaderSummary.model_validate(resource.uploader),
            attachment_count=entry.attachment_count,
            created_at=resource.created_at,
            updated_at=resource.updated_at,
        )

    @staticmethod
    def _require_admin(user: User) -> None:
        if user.role != UserRole.ADMIN:
            raise ForbiddenError("You do not have permission to review resources.")
