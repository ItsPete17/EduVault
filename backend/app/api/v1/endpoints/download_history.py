from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_current_user, get_download_history_repository
from app.core.enums import DownloadHistorySort
from app.models.user import User
from app.repositories.download_history import DownloadHistoryRepository
from app.schemas.download_history import (
    DownloadHistoryPage,
    DownloadHistoryQuery,
)
from app.services.download_history import DownloadHistoryService


router = APIRouter(prefix="/download-history")


@router.get("", response_model=DownloadHistoryPage)
def list_download_history(
    history: Annotated[DownloadHistoryRepository, Depends(get_download_history_repository)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    sort: DownloadHistorySort = DownloadHistorySort.NEWEST,
) -> DownloadHistoryPage:
    query = DownloadHistoryQuery(
        search=search,
        page=page,
        size=size,
        sort=sort,
    )
    items, total = DownloadHistoryService(history).list_mine(current_user, query)
    return DownloadHistoryPage.create(items, page=page, size=size, total=total)
