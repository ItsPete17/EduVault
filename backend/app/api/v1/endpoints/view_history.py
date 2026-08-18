from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import (
    get_catalog_repository,
    get_current_user,
    get_resource_repository,
    get_view_history_repository,
)
from app.core.enums import EngagementSort
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.repositories.resource import ResourceRepository
from app.repositories.view_history import ViewHistoryRepository
from app.schemas.engagement import (
    EngagementQuery,
    ViewHistoryPage,
    ViewRecordRead,
)
from app.services.view_history import ViewHistoryService


history_router = APIRouter(prefix="/view-history")
resource_router = APIRouter(prefix="/resources")


def service(
    views: ViewHistoryRepository,
    resources: ResourceRepository,
    catalog: CatalogRepository,
) -> ViewHistoryService:
    return ViewHistoryService(views, resources, catalog)


@resource_router.post("/{resource_id}/views", response_model=ViewRecordRead)
def record_resource_view(
    resource_id: int,
    views: Annotated[ViewHistoryRepository, Depends(get_view_history_repository)],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ViewRecordRead:
    view, recorded = service(views, resources, catalog).record(current_user, resource_id)
    return ViewRecordRead(recorded=recorded, viewed_at=view.viewed_at)


@history_router.get("", response_model=ViewHistoryPage)
def list_view_history(
    views: Annotated[ViewHistoryRepository, Depends(get_view_history_repository)],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    sort: EngagementSort = EngagementSort.NEWEST,
) -> ViewHistoryPage:
    query = EngagementQuery(search=search, page=page, size=size, sort=sort)
    items, total = service(views, resources, catalog).list_mine(current_user, query)
    return ViewHistoryPage.create(items, page=page, size=size, total=total)
