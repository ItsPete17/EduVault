from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.dependencies import (
    get_catalog_repository,
    get_optional_current_user,
    get_resource_repository,
    require_roles,
)
from app.core.enums import ResourceSort, ResourceStatus, UserRole
from app.models.resource import Resource
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.repositories.resource import ResourceRepository
from app.schemas.resource import (
    ResourceCreate,
    ResourceListQuery,
    ResourcePage,
    ResourceRead,
    ResourceUpdate,
)
from app.services.resource import ResourceService

router = APIRouter(prefix="/resources")
creator = require_roles(UserRole.LECTURER, UserRole.ADMIN)
lecturer = require_roles(UserRole.LECTURER)
admin = require_roles(UserRole.ADMIN)


def make_query(
    search: str | None,
    category_id: int | None,
    subject_id: int | None,
    resource_status: ResourceStatus | None,
    page: int,
    size: int,
    sort: ResourceSort,
) -> ResourceListQuery:
    return ResourceListQuery(
        search=search,
        category_id=category_id,
        subject_id=subject_id,
        status=resource_status,
        page=page,
        size=size,
        sort=sort,
    )


@router.get("", response_model=ResourcePage, summary="Browse approved resources")
def list_public_resources(
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)],
    search: str | None = Query(default=None, max_length=200),
    category_id: int | None = Query(default=None, gt=0),
    subject_id: int | None = Query(default=None, gt=0),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=12, ge=1, le=100),
    sort: ResourceSort = ResourceSort.NEWEST,
    course_id: int | None = Query(default=None, gt=0),
    visibility: Literal["public", "course"] | None = None,
) -> ResourcePage:
    query = make_query(search, category_id, subject_id, None, page, size, sort)
    query.course_id = course_id
    query.visibility = visibility
    items, total = ResourceService(resources, catalog).list_public(query, current_user)
    return ResourcePage.create(items, page=page, size=size, total=total)


@router.get("/mine", response_model=ResourcePage, summary="List the lecturer's resources")
def list_my_resources(
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(lecturer)],
    search: str | None = Query(default=None, max_length=200),
    category_id: int | None = Query(default=None, gt=0),
    subject_id: int | None = Query(default=None, gt=0),
    resource_status: ResourceStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=12, ge=1, le=100),
    sort: ResourceSort = ResourceSort.NEWEST,
) -> ResourcePage:
    query = make_query(search, category_id, subject_id, resource_status, page, size, sort)
    items, total = ResourceService(resources, catalog).list_mine(current_user, query)
    return ResourcePage.create(items, page=page, size=size, total=total)


@router.get("/manage", response_model=ResourcePage, summary="List all resources for administrators")
def list_managed_resources(
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin)],
    search: str | None = Query(default=None, max_length=200),
    category_id: int | None = Query(default=None, gt=0),
    subject_id: int | None = Query(default=None, gt=0),
    resource_status: ResourceStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    sort: ResourceSort = ResourceSort.NEWEST,
) -> ResourcePage:
    query = make_query(search, category_id, subject_id, resource_status, page, size, sort)
    items, total = ResourceService(resources, catalog).list_all(query)
    return ResourcePage.create(items, page=page, size=size, total=total)


@router.post("", response_model=ResourceRead, status_code=status.HTTP_201_CREATED)
def create_resource(
    data: ResourceCreate,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(creator)],
) -> Resource:
    return ResourceService(resources, catalog).create(current_user, data)


@router.get("/{resource_id}", response_model=ResourceRead)
def get_resource(
    resource_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)],
) -> Resource:
    return ResourceService(resources, catalog).get_visible(resource_id, current_user)


@router.patch("/{resource_id}", response_model=ResourceRead)
def update_resource(
    resource_id: int,
    data: ResourceUpdate,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(creator)],
) -> Resource:
    return ResourceService(resources, catalog).update(current_user, resource_id, data)


@router.delete("/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_resource(
    resource_id: int,
    resources: Annotated[ResourceRepository, Depends(get_resource_repository)],
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    current_user: Annotated[User, Depends(creator)],
) -> Response:
    ResourceService(resources, catalog).archive(current_user, resource_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
