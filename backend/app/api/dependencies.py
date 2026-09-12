from collections.abc import Callable
import logging
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jwt.exceptions import InvalidTokenError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import UserRole
from app.core.security import decode_access_token
from app.core.identity_security import utcnow
from app.db.session import get_db
from app.models.user import User
from app.repositories.catalog import CatalogRepository, SQLAlchemyCatalogRepository
from app.repositories.analytics import AnalyticsRepository, SQLAlchemyAnalyticsRepository
from app.repositories.download_history import (
    DownloadHistoryRepository,
    SQLAlchemyDownloadHistoryRepository,
)
from app.repositories.resource import ResourceRepository, SQLAlchemyResourceRepository
from app.repositories.resource_file import (
    ResourceFileRepository,
    SQLAlchemyResourceFileRepository,
)
from app.repositories.review import ReviewRepository, SQLAlchemyReviewRepository
from app.repositories.saved_resource import (
    SavedResourceRepository,
    SQLAlchemySavedResourceRepository,
)
from app.repositories.user import SQLAlchemyUserRepository, UserRepository
from app.repositories.admin_user import SQLAlchemyAdminUserRepository, AdminUserRepository
from app.repositories.view_history import (
    SQLAlchemyViewHistoryRepository,
    ViewHistoryRepository,
)
from app.services.storage import LocalStorageService, StorageService

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.api_v1_prefix}/auth/login")
optional_oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.api_v1_prefix}/auth/login", auto_error=False
)
logger = logging.getLogger(__name__)


def get_user_repository(db: Annotated[Session, Depends(get_db)]) -> UserRepository:
    return SQLAlchemyUserRepository(db)


def get_identity_repository(users: Annotated[UserRepository, Depends(get_user_repository)]):
    return users.identity_repository()


def get_admin_user_repository(db: Annotated[Session, Depends(get_db)]) -> AdminUserRepository:
    return SQLAlchemyAdminUserRepository(db)


def get_catalog_repository(db: Annotated[Session, Depends(get_db)]) -> CatalogRepository:
    return SQLAlchemyCatalogRepository(db)


def get_resource_repository(db: Annotated[Session, Depends(get_db)]) -> ResourceRepository:
    return SQLAlchemyResourceRepository(db)


def get_resource_file_repository(
    db: Annotated[Session, Depends(get_db)],
) -> ResourceFileRepository:
    return SQLAlchemyResourceFileRepository(db)


def get_review_repository(db: Annotated[Session, Depends(get_db)]) -> ReviewRepository:
    return SQLAlchemyReviewRepository(db)


def get_download_history_repository(
    db: Annotated[Session, Depends(get_db)],
) -> DownloadHistoryRepository:
    return SQLAlchemyDownloadHistoryRepository(db)


def get_saved_resource_repository(
    db: Annotated[Session, Depends(get_db)],
) -> SavedResourceRepository:
    return SQLAlchemySavedResourceRepository(db)


def get_view_history_repository(
    db: Annotated[Session, Depends(get_db)],
) -> ViewHistoryRepository:
    return SQLAlchemyViewHistoryRepository(db)


def get_analytics_repository(
    db: Annotated[Session, Depends(get_db)],
) -> AnalyticsRepository:
    return SQLAlchemyAnalyticsRepository(db)


def get_storage_service() -> StorageService:
    return LocalStorageService(settings.storage_path)


def authentication_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    request: Request,
    token: Annotated[str, Depends(oauth2_scheme)],
    users: Annotated[UserRepository, Depends(get_user_repository)],
) -> User:
    try:
        user_id, _, session_id = decode_access_token(token)
    except InvalidTokenError as exc:
        logger.warning(
            "Authentication rejected an invalid or expired token",
            extra={"event": "authentication_rejected", "path": request.url.path},
        )
        raise authentication_error() from exc

    user = users.get_by_id(user_id)
    session = users.get_session(session_id)
    if (user is None or not user.is_active or user.email_verified_at is None or
        session is None or session.user_id != user_id or session.revoked_at is not None or session.expires_at <= utcnow()):
        logger.warning(
            "Authentication rejected an unavailable or inactive account",
            extra={
                "event": "authentication_rejected",
                "path": request.url.path,
                "user_id": user_id,
            },
        )
        raise authentication_error()
    request.state.session_id = session_id
    return user


def get_optional_current_user(
    request: Request,
    token: Annotated[str | None, Depends(optional_oauth2_scheme)],
    users: Annotated[UserRepository, Depends(get_user_repository)],
) -> User | None:
    if token is None:
        return None
    return get_current_user(request=request, token=token, users=users)


def require_roles(*allowed_roles: UserRole) -> Callable[..., User]:
    allowed = frozenset(allowed_roles)

    def role_checker(current_user: Annotated[User, Depends(get_current_user)]) -> User:
        if current_user.role not in allowed:
            logger.warning(
                "Role authorization rejected an action",
                extra={"event": "role_rejected", "user_id": current_user.id},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action",
            )
        return current_user

    return role_checker
