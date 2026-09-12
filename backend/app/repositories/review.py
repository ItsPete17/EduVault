from typing import Protocol

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import ReviewPersistenceError
from app.models.resource import Resource
from app.models.resource_review import ResourceReview
from app.repositories.notification import notify_resource_approval


class ReviewRepository(Protocol):
    def get_resource_for_update(self, resource_id: int) -> Resource | None: ...

    def list_for_resource(self, resource_id: int) -> list[ResourceReview]: ...

    def save_decision(
        self, resource: Resource, review: ResourceReview
    ) -> ResourceReview: ...


class SQLAlchemyReviewRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_resource_for_update(self, resource_id: int) -> Resource | None:
        return self.db.scalar(
            select(Resource).where(Resource.id == resource_id).with_for_update().execution_options(populate_existing=True)
        )

    def list_for_resource(self, resource_id: int) -> list[ResourceReview]:
        return list(
            self.db.scalars(
                select(ResourceReview)
                .options(joinedload(ResourceReview.reviewer))
                .where(ResourceReview.resource_id == resource_id)
                .order_by(ResourceReview.created_at.desc(), ResourceReview.id.desc())
            )
        )

    def save_decision(
        self, resource: Resource, review: ResourceReview
    ) -> ResourceReview:
        self.db.add(resource)
        self.db.add(review)
        try:
            notify_resource_approval(self.db, resource, review)
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise ReviewPersistenceError(
                "The review decision and audit history could not be saved atomically."
            ) from exc
        self.db.refresh(review)
        return self.db.scalar(
            select(ResourceReview)
            .options(joinedload(ResourceReview.reviewer))
            .where(ResourceReview.id == review.id)
        ) or review
