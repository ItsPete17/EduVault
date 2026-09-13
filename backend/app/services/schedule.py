from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from app.core.config import settings
from app.core.exceptions import ConflictError, NotFoundError
from app.models.teaching import CourseSchedule, CourseScheduleOverride
from app.repositories.schedule import ScheduleRepository
from app.schemas.teaching import SessionRead


class ScheduleService:
    def __init__(self, courses):
        self.courses = courses
        self.schedules = ScheduleRepository(courses.courses.db)

    def rules(self, user, course_id):
        self.courses.require(user, course_id)
        return self.schedules.rules(course_id)

    def save(self, user, course_id, data, schedule_id=None):
        course = self.courses.require(user, course_id, manage=True, write=True)
        if data.effective_start_date < course.term.start_date or data.effective_end_date > course.term.end_date:
            raise ConflictError("Schedule dates must stay within the academic term")
        row = self.schedules.get(course_id, schedule_id) if schedule_id else CourseSchedule(course_id=course_id, is_active=True)
        if row is None:
            raise NotFoundError("Schedule not found")
        if not schedule_id and len(self.schedules.rules(course_id)) >= 100:
            raise ConflictError("A class supports at most 100 active recurring schedule rules")
        if schedule_id and row.overrides:
            # Editing a recurring rule must not silently detach existing overrides.
            for override in row.overrides:
                if not data.effective_start_date <= override.date <= data.effective_end_date or override.date.weekday() != data.day_of_week:
                    raise ConflictError("Existing overrides must still fall on this recurring schedule")
        for key, value in data.model_dump().items():
            setattr(row, key, value)
        self.courses.courses.commit(row)
        return row

    def remove(self, user, course_id, schedule_id):
        self.courses.require(user, course_id, manage=True, write=True)
        row = self.schedules.get(course_id, schedule_id)
        if row is None:
            raise NotFoundError("Schedule not found")
        row.is_active = False
        self.courses.courses.commit(row)

    def override(self, user, course_id, schedule_id, data):
        self.courses.require(user, course_id, manage=True, write=True)
        schedule = self.schedules.get(course_id, schedule_id)
        if not schedule or not schedule.is_active:
            raise NotFoundError("Schedule not found")
        if data.date.weekday() != schedule.day_of_week or not schedule.effective_start_date <= data.date <= schedule.effective_end_date:
            raise ConflictError("An override must match an occurrence of this schedule")
        row = self.schedules.override(schedule_id, data.date) or CourseScheduleOverride(schedule_id=schedule_id)
        for key, value in data.model_dump().items():
            setattr(row, key, value)
        self.courses.courses.commit(row)
        return {"id": row.id, "date": row.date, "status": row.status}

    def upcoming(self, user, *, start_date=None, days=7, course_id=None, limit=100, active_only=False):
        if course_id is not None:
            self.courses.require(user, course_id)
        zone = ZoneInfo(settings.app_timezone)
        now = datetime.now(zone)
        start = start_date or now.date()
        end = start + timedelta(days=days - 1)
        rules = self.schedules.upcoming_rules(user, start, end, course_id, active_only=True) if active_only else self.schedules.upcoming_rules(user, start, end, course_id)
        if len(rules) > 500:
            raise ConflictError("Narrow the schedule window or choose one class")
        sessions = []
        for rule in rules:
            first = max(start, rule.effective_start_date)
            first += timedelta(days=(rule.day_of_week - first.weekday()) % 7)
            last = min(end, rule.effective_end_date)
            overrides = {row.date: row for row in rule.overrides}
            while first <= last:
                override = overrides.get(first)
                start_time = (override.replacement_start_time if override else None) or rule.start_time
                end_time = (override.replacement_end_time if override else None) or rule.end_time
                starts_at = datetime.combine(first, start_time, zone)
                ends_at = datetime.combine(first, end_time, zone)
                # Nonexistent DST wall times are skipped; ambiguous times use fold=0.
                valid = all(value.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None) == value.replace(tzinfo=None)
                            for value in (starts_at, ends_at))
                if valid and (start_date is not None or ends_at >= now):
                    sessions.append(SessionRead(
                        schedule_id=rule.id, course_id=rule.course_id, course_title=rule.course.title,
                        date=first, starts_at=starts_at, ends_at=ends_at, timezone=settings.app_timezone,
                        location=(override.replacement_location if override else None) or rule.location,
                        status=override.status if override else "scheduled",
                        note=override.note if override else None,
                    ))
                first += timedelta(days=7)
        return sorted(sessions, key=lambda row: (row.starts_at, row.course_id, row.schedule_id))[:limit]
