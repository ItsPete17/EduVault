from typing import Protocol

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.enums import DownloadHistorySort
from app.core.exceptions import DownloadHistoryPersistenceError
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.schemas.download_history import DownloadHistoryQuery


class DownloadHistoryRepository(Protocol):
    def create(self, history: DownloadHistory) -> DownloadHistory: ...

    def list_for_user(
        self, user_id: int, query: DownloadHistoryQuery
    ) -> tuple[list[DownloadHistory], int]: ...


class SQLAlchemyDownloadHistoryRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def _loading_options() -> tuple[object, ...]:
        return (
            joinedload(DownloadHistory.resource).joinedload(Resource.category),
            joinedload(DownloadHistory.resource).joinedload(Resource.subject),
            joinedload(DownloadHistory.file),
        )

    @staticmethod
    def _search_condition(search: str | None) -> object | None:
        if not search:
            return None
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        return or_(
            Resource.title.ilike(pattern, escape="\\"),
            ResourceFile.original_filename.ilike(pattern, escape="\\"),
        )

    def _by_id(self, history_id: int) -> DownloadHistory | None:
        return self.db.scalar(
            select(DownloadHistory)
            .options(*self._loading_options())
            .where(DownloadHistory.id == history_id)
        )

    def create(self, history: DownloadHistory) -> DownloadHistory:
        self.db.add(history)
        try:
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise DownloadHistoryPersistenceError(
                "The authorized file transfer could not be recorded."
            ) from exc
        self.db.refresh(history)
        return self._by_id(history.id) or history

    def list_for_user(
        self, user_id: int, query: DownloadHistoryQuery
    ) -> tuple[list[DownloadHistory], int]:
        conditions = [DownloadHistory.user_id == user_id]
        search_condition = self._search_condition(query.search)
        if search_condition is not None:
            conditions.append(search_condition)
        joined = (
            select(DownloadHistory)
            .join(DownloadHistory.resource)
            .outerjoin(DownloadHistory.file)
        )
        total = self.db.scalar(
            select(func.count(DownloadHistory.id))
            .select_from(DownloadHistory)
            .join(DownloadHistory.resource)
            .outerjoin(DownloadHistory.file)
            .where(*conditions)
        ) or 0
        direction = (
            DownloadHistory.downloaded_at.desc()
            if query.sort == DownloadHistorySort.NEWEST
            else DownloadHistory.downloaded_at.asc()
        )
        statement = (
            joined.options(*self._loading_options())
            .execution_options(populate_existing=True)
            .where(*conditions)
            .order_by(
                direction,
                DownloadHistory.id.desc()
                if query.sort == DownloadHistorySort.NEWEST
                else DownloadHistory.id.asc(),
            )
            .offset((query.page - 1) * query.size)
            .limit(query.size)
        )
        return list(self.db.scalars(statement)), total
