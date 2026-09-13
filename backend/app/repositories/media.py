from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import insert
from app.models.learning import MediaProgress


class MediaRepository:
    def __init__(self, db):
        self.db = db

    def get(self, user_id, file_id):
        return self.db.scalar(select(MediaProgress).where(
            MediaProgress.user_id == user_id, MediaProgress.resource_file_id == file_id))

    def save(self, user_id, file_id, data, now):
        # A single upsert prevents first-write races and preserves monotonic max.
        duration = data.duration_seconds
        position = min(data.position_seconds, duration) if duration else data.position_seconds
        complete = bool(duration and position >= duration * .95)
        values = dict(user_id=user_id, resource_file_id=file_id, first_started_at=now,
            last_position_seconds=position, max_position_seconds=position,
            duration_seconds=duration, last_watched_at=now, completed_at=now if complete else None)
        statement = insert(MediaProgress).values(**values)
        excluded = statement.excluded
        current_duration = func.coalesce(excluded.duration_seconds, MediaProgress.duration_seconds)
        current_position = func.least(excluded.last_position_seconds, func.coalesce(current_duration, 86400))
        statement = statement.on_conflict_do_update(constraint="uq_media_progress_user_file", set_={
            "last_position_seconds": current_position,
            "max_position_seconds": func.greatest(MediaProgress.max_position_seconds, current_position),
            "duration_seconds": current_duration,
            "last_watched_at": now, "updated_at": now,
            "completed_at": func.coalesce(MediaProgress.completed_at, case((current_position >= current_duration * .95, now))),
        })
        self.db.execute(statement)
        self.db.commit()
        self.db.expire_all()
        return self.get(user_id, file_id)
