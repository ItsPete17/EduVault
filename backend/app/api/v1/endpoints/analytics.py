from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import (
    get_analytics_repository,
    get_current_user,
    require_roles,
)
from app.core.enums import UserRole
from app.models.user import User
from app.repositories.analytics import AnalyticsRepository
from app.schemas.analytics import (
    AdminAnalyticsRead,
    LecturerAnalyticsRead,
    PersonalAnalyticsRead,
)
from app.services.analytics import AnalyticsService


router = APIRouter(prefix="/analytics")
lecturer = require_roles(UserRole.LECTURER)
admin = require_roles(UserRole.ADMIN)


@router.get("/me", response_model=PersonalAnalyticsRead)
def personal_analytics(
    analytics: Annotated[AnalyticsRepository, Depends(get_analytics_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> PersonalAnalyticsRead:
    return AnalyticsService(analytics).personal(current_user)


@router.get("/lecturer", response_model=LecturerAnalyticsRead)
def lecturer_analytics(
    analytics: Annotated[AnalyticsRepository, Depends(get_analytics_repository)],
    current_user: Annotated[User, Depends(lecturer)],
) -> LecturerAnalyticsRead:
    return AnalyticsService(analytics).lecturer(current_user)


@router.get("/admin", response_model=AdminAnalyticsRead)
def admin_analytics(
    analytics: Annotated[AnalyticsRepository, Depends(get_analytics_repository)],
    current_user: Annotated[User, Depends(admin)],
) -> AdminAnalyticsRead:
    return AnalyticsService(analytics).admin(current_user)
