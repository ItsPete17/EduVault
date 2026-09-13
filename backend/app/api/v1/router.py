from fastapi import APIRouter
from app.api.v1.endpoints import account, google_identity
from app.api.v1.endpoints import media
from app.api.v1.endpoints import assistant

from app.api.v1.endpoints import (
    analytics,
    admin_users,
    auth,
    categories,
    courses,
    teaching,
    download_history,
    health,
    resource_files,
    resources,
    reviews,
    saved_resources,
    subjects,
    view_history,
)

api_router = APIRouter()
api_router.include_router(media.router, tags=["Secure video"])
api_router.include_router(assistant.router, tags=["Learning assistant"])
api_router.include_router(account.router, tags=["Account identity and security"])
api_router.include_router(google_identity.router, tags=["Google identity"])
api_router.include_router(teaching.router, tags=["Teaching workspace"])
api_router.include_router(courses.router, tags=["Courses and academic terms"])
api_router.include_router(admin_users.router, tags=["Account administration"])
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router, tags=["Authentication"])
api_router.include_router(analytics.router, tags=["Analytics"])
api_router.include_router(categories.router, tags=["Categories"])
api_router.include_router(subjects.router, tags=["Subjects"])
api_router.include_router(download_history.router, tags=["Download history"])
api_router.include_router(saved_resources.router, tags=["Saved resources"])
api_router.include_router(view_history.history_router, tags=["View history"])
api_router.include_router(view_history.resource_router, tags=["Resource views"])
api_router.include_router(resource_files.router, tags=["Resource files"])
api_router.include_router(reviews.router, tags=["Resource reviews"])
api_router.include_router(resources.router, tags=["Resources"])
