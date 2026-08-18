from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.api.dependencies import (
    get_current_user,
    get_resource_repository,
    get_saved_resource_repository,
)
from app.core.enums import EngagementSort
from app.models.saved_resource import SavedResource
from app.models.user import User
from app.repositories.resource import ResourceRepository
from app.repositories.saved_resource import SavedResourceRepository
from app.schemas.engagement import (
    EngagementQuery,
    SavedResourcePage,
    SavedResourceRead,
    SavedResourceStatus,
)
from app.services.saved_resource import SavedResourceService


router = APIRouter(prefix="/saved-resources")


def service(
    saved_resources: SavedResourceRepository,
    resources: ResourceRepository,
) -> SavedResourceService:
    return SavedResourceService(saved_resources, resources)


@router.get("", response_model=SavedResourcePage)
def list_saved_resources(
    saved_resources: Annotated[
        SavedResourceRepository, Depends(get_saved_resource_repository)
    ],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    sort: EngagementSort = EngagementSort.NEWEST,
) -> SavedResourcePage:
    query = EngagementQuery(search=search, page=page, size=size, sort=sort)
    items, total = service(saved_resources, resources).list_mine(current_user, query)
    return SavedResourcePage.create(items, page=page, size=size, total=total)


@router.get("/status", response_model=SavedResourceStatus)
def read_saved_status(
    saved_resources: Annotated[
        SavedResourceRepository, Depends(get_saved_resource_repository)
    ],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
    resource_ids: str = Query(min_length=1, max_length=1000),
) -> SavedResourceStatus:
    try:
        parsed = [int(value) for value in resource_ids.split(",")]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="resource_ids must be a comma-separated list of positive integers",
        ) from exc
    if not parsed or any(value <= 0 for value in parsed) or len(set(parsed)) > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="resource_ids must contain 1 to 100 positive integers",
        )
    return SavedResourceStatus(
        resource_ids=service(saved_resources, resources).status(current_user, parsed)
    )


@router.post(
    "/{resource_id}",
    response_model=SavedResourceRead,
    status_code=status.HTTP_201_CREATED,
)
def save_resource(
    resource_id: int,
    saved_resources: Annotated[
        SavedResourceRepository, Depends(get_saved_resource_repository)
    ],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> SavedResource:
    return service(saved_resources, resources).save(current_user, resource_id)


@router.delete("/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_saved_resource(
    resource_id: int,
    saved_resources: Annotated[
        SavedResourceRepository, Depends(get_saved_resource_repository)
    ],
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    service(saved_resources, resources).remove(current_user, resource_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
