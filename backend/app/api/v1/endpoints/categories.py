from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.dependencies import get_catalog_repository, require_roles
from app.core.enums import UserRole
from app.models.category import Category
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.schemas.catalog import CategoryCreate, CategoryRead, CategoryUpdate
from app.services.catalog import CatalogService

router = APIRouter(prefix="/categories")
admin_user = require_roles(UserRole.ADMIN)


@router.get("", response_model=list[CategoryRead], summary="List public resource categories")
def list_categories(
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
) -> list[Category]:
    return CatalogService(catalog).list_categories()


@router.post("", response_model=CategoryRead, status_code=status.HTTP_201_CREATED)
def create_category(
    data: CategoryCreate,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Category:
    return CatalogService(catalog).create_category(data)


@router.get("/{category_id}", response_model=CategoryRead)
def get_category(
    category_id: int,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
) -> Category:
    return CatalogService(catalog).get_category(category_id)


@router.patch("/{category_id}", response_model=CategoryRead)
def update_category(
    category_id: int,
    data: CategoryUpdate,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Category:
    return CatalogService(catalog).update_category(category_id, data)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Response:
    CatalogService(catalog).delete_category(category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
