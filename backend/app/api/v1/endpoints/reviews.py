from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import (
    get_resource_file_repository,
    get_resource_repository,
    get_review_repository,
    require_roles,
)
from app.core.enums import ResourceSort, UserRole
from app.models.resource_review import ResourceReview
from app.models.user import User
from app.repositories.resource import ResourceRepository
from app.repositories.resource_file import ResourceFileRepository
from app.repositories.review import ReviewRepository
from app.schemas.review import (
    ResourceReviewRead,
    ResourceStatsRead,
    ReviewQueuePage,
    ReviewQueueQuery,
    ReviewRequest,
)
from app.services.review import ReviewService


router = APIRouter(prefix="/resources")
admin = require_roles(UserRole.ADMIN)
review_history_viewer = require_roles(UserRole.LECTURER, UserRole.ADMIN)
stats_viewer = require_roles(UserRole.LECTURER, UserRole.ADMIN)


def get_service(
    resources: ResourceRepository,
    files: ResourceFileRepository,
    reviews: ReviewRepository,
) -> ReviewService:
    return ReviewService(resources, files, reviews)


@router.get("/review-queue", response_model=ReviewQueuePage)
def list_review_queue(
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    reviews: Annotated[ReviewRepository, Depends(get_review_repository)],
    current_user: Annotated[User, Depends(admin)],
    search: str | None = Query(default=None, max_length=200),
    category_id: int | None = Query(default=None, gt=0),
    subject_id: int | None = Query(default=None, gt=0),
    uploader_id: int | None = Query(default=None, gt=0),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=12, ge=1, le=100),
    sort: ResourceSort = ResourceSort.NEWEST,
) -> ReviewQueuePage:
    query = ReviewQueueQuery(
        search=search,
        category_id=category_id,
        subject_id=subject_id,
        uploader_id=uploader_id,
        page=page,
        size=size,
        sort=sort,
    )
    items, total = get_service(resources, files, reviews).queue(current_user, query)
    return ReviewQueuePage.create(items, page=page, size=size, total=total)


@router.get("/stats", response_model=ResourceStatsRead)
def get_resource_stats(
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    reviews: Annotated[ReviewRepository, Depends(get_review_repository)],
    current_user: Annotated[User, Depends(stats_viewer)],
) -> ResourceStatsRead:
    return get_service(resources, files, reviews).stats(current_user)


@router.post("/{resource_id}/review", response_model=ResourceReviewRead)
def review_resource(
    resource_id: int,
    request: ReviewRequest,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    reviews: Annotated[ReviewRepository, Depends(get_review_repository)],
    current_user: Annotated[User, Depends(admin)],
) -> ResourceReview:
    return get_service(resources, files, reviews).review(current_user, resource_id, request)


@router.get("/{resource_id}/reviews", response_model=list[ResourceReviewRead])
def list_resource_reviews(
    resource_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    files: Annotated[ResourceFileRepository, Depends(get_resource_file_repository)],
    reviews: Annotated[ReviewRepository, Depends(get_review_repository)],
    current_user: Annotated[User, Depends(review_history_viewer)],
) -> list[ResourceReview]:
    return get_service(resources, files, reviews).history(current_user, resource_id)
