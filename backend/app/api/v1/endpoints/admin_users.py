from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_admin_user_repository, require_roles
from app.core.enums import UserRole
from app.models.user import User
from app.repositories.admin_user import AdminUserRepository
from app.schemas.admin_user import AdminUserPage, AdminUserQuery, AdminUserRead, AdminUserUpdate
from app.services.admin_user import AdminUserService

router = APIRouter(prefix="/admin/users")
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
Repository = Annotated[AdminUserRepository, Depends(get_admin_user_repository)]


@router.get("", response_model=AdminUserPage)
def list_users(actor: Admin, users: Repository, query: Annotated[AdminUserQuery, Query()]) -> AdminUserPage:
    items, total = AdminUserService(users).list_users(actor, query)
    return AdminUserPage.create(items, query, total)


@router.get("/{user_id}", response_model=AdminUserRead)
def get_user(user_id: int, actor: Admin, users: Repository) -> AdminUserRead:
    return AdminUserService(users).get(actor, user_id)


@router.patch("/{user_id}", response_model=AdminUserRead)
def update_user(user_id: int, data: AdminUserUpdate, actor: Admin, users: Repository) -> AdminUserRead:
    return AdminUserService(users).update(actor, user_id, data)
