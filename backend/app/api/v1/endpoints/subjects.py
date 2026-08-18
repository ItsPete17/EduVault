from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.dependencies import get_catalog_repository, require_roles
from app.core.enums import UserRole
from app.models.subject import Subject
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.schemas.catalog import SubjectCreate, SubjectRead, SubjectUpdate
from app.services.catalog import CatalogService

router = APIRouter(prefix="/subjects")
admin_user = require_roles(UserRole.ADMIN)


@router.get("", response_model=list[SubjectRead], summary="List public academic subjects")
def list_subjects(
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
) -> list[Subject]:
    return CatalogService(catalog).list_subjects()


@router.post("", response_model=SubjectRead, status_code=status.HTTP_201_CREATED)
def create_subject(
    data: SubjectCreate,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Subject:
    return CatalogService(catalog).create_subject(data)


@router.get("/{subject_id}", response_model=SubjectRead)
def get_subject(
    subject_id: int,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
) -> Subject:
    return CatalogService(catalog).get_subject(subject_id)


@router.patch("/{subject_id}", response_model=SubjectRead)
def update_subject(
    subject_id: int,
    data: SubjectUpdate,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Subject:
    return CatalogService(catalog).update_subject(subject_id, data)


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(
    subject_id: int,
    catalog: Annotated[CatalogRepository, Depends(get_catalog_repository)],
    _: Annotated[User, Depends(admin_user)],
) -> Response:
    CatalogService(catalog).delete_subject(subject_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
