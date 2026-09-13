from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload
from app.models.course import Course
from app.models.teaching import CourseSchedule, CourseScheduleOverride
from app.services.resource_access import course_access_condition


class ScheduleRepository:
    def __init__(self, db):
        self.db = db

    def get(self, course_id, schedule_id):
        return self.db.scalar(select(CourseSchedule).where(
            CourseSchedule.id == schedule_id, CourseSchedule.course_id == course_id))

    def rules(self, course_id):
        return list(self.db.scalars(select(CourseSchedule).where(
            CourseSchedule.course_id == course_id, CourseSchedule.is_active.is_(True))
            .order_by(CourseSchedule.day_of_week, CourseSchedule.start_time).limit(100)))

    def override(self, schedule_id, on_date):
        return self.db.scalar(select(CourseScheduleOverride).where(
            CourseScheduleOverride.schedule_id == schedule_id, CourseScheduleOverride.date == on_date))

    def upcoming_rules(self, user, start_date, end_date, course_id=None, *, active_only=False):
        conditions = [
            CourseSchedule.is_active.is_(True),
            CourseSchedule.effective_start_date <= end_date,
            CourseSchedule.effective_end_date >= start_date,
            course_access_condition(user),
        ]
        if course_id is None:
            conditions.append(Course.status == "active")
        else:
            conditions.append(Course.id == course_id)
        if active_only:
            conditions.extend([Course.status == "active", Course.term.has(is_active=True)])
        return list(self.db.scalars(select(CourseSchedule).join(Course).where(*conditions)
            .options(joinedload(CourseSchedule.course),
                     selectinload(CourseSchedule.overrides.and_(
                         CourseScheduleOverride.date >= start_date, CourseScheduleOverride.date <= end_date)))
            .order_by(CourseSchedule.id).limit(501)))
