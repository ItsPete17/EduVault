"""PostgreSQL course queries and transaction boundary."""
from datetime import datetime, timedelta, timezone
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload
from app.core.enums import UserRole, ResourceStatus
from app.core.exceptions import ConflictError
from app.models.course import AcademicTerm, Course, CourseEnrollment, CourseInstructor, ResourceCourse
from app.models.resource import Resource
from app.models.subject import Subject
from app.models.teaching import ResourceQuestion
from app.models.user import User
from app.models.download_history import DownloadHistory
from app.models.resource_view_history import ResourceViewHistory
from app.services.resource_access import course_access_condition, resource_access_condition


def search_pattern(value: str) -> str:
    return "%" + value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


class CourseRepository:
    def __init__(self, db: Session):
        self.db = db

    def commit(self, *entities):
        try:
            self.db.add_all(entities)
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            raise ConflictError("This change conflicts with an existing or referenced record") from None

    def term(self, term_id):
        return self.db.get(AcademicTerm, term_id)

    def terms(self, query):
        conditions = []
        if query.search:
            conditions.append(or_(AcademicTerm.name.ilike(search_pattern(query.search), escape="\\"),
                                  AcademicTerm.code.ilike(search_pattern(query.search), escape="\\")))
        total = self.db.scalar(select(func.count(AcademicTerm.id)).where(*conditions)) or 0
        rows = list(self.db.scalars(select(AcademicTerm).where(*conditions).order_by(
            AcademicTerm.start_date.desc(), AcademicTerm.id.desc()
        ).offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total

    def term_referenced(self, term_id):
        return bool(self.db.scalar(select(Course.id).where(Course.academic_term_id == term_id).limit(1)))

    def subject(self, subject_id):
        return self.db.get(Subject, subject_id)

    @staticmethod
    def loaders():
        return (joinedload(Course.term), joinedload(Course.subject),
                selectinload(Course.instructors).joinedload(CourseInstructor.user))

    def get(self, course_id, *, lock=False):
        statement = select(Course).where(Course.id == course_id).options(*self.loaders()).execution_options(populate_existing=True)
        if lock:
            statement = statement.with_for_update(of=Course)
        return self.db.scalar(statement)

    def by_code(self, code):
        return self.db.scalar(select(Course).where(Course.join_code == code).with_for_update())

    def instructor(self, course_id, user_id):
        return self.db.scalar(select(CourseInstructor).where(
            CourseInstructor.course_id == course_id, CourseInstructor.user_id == user_id
        ).execution_options(populate_existing=True))

    def enrollment(self, course_id, user_id):
        return self.db.scalar(select(CourseEnrollment).where(
            CourseEnrollment.course_id == course_id, CourseEnrollment.user_id == user_id
        ).execution_options(populate_existing=True))

    def user(self, *, user_id=None, email=None, lock=False):
        statement = select(User).where(User.id == user_id) if user_id is not None else select(User).where(User.email == email.lower())
        if lock:
            statement = statement.with_for_update()
        return self.db.scalar(statement.execution_options(populate_existing=True))

    def list_courses(self, user, query):
        conditions = []
        if user.role != UserRole.ADMIN:
            allowed = course_access_condition(user)
            if user.role == UserRole.STUDENT and not query.manage:
                # Pending requests show only a safe course identity, not its hub.
                pending = select(CourseEnrollment.id).where(
                    CourseEnrollment.course_id == Course.id,
                    CourseEnrollment.user_id == user.id,
                    CourseEnrollment.status == "pending",
                ).exists()
                allowed = or_(allowed, pending)
            conditions.append(allowed)
        if query.manage and user.role == UserRole.STUDENT:
            conditions.append(Course.id == -1)
        for field in ("academic_term_id", "subject_id", "status"):
            if getattr(query, field) is not None:
                conditions.append(getattr(Course, field) == getattr(query, field))
        if query.instructor_id:
            conditions.append(select(CourseInstructor.id).where(
                CourseInstructor.course_id == Course.id, CourseInstructor.user_id == query.instructor_id,
                CourseInstructor.is_active.is_(True),
            ).exists())
        if query.resource_id:
            conditions.append(select(ResourceCourse.resource_id).join(Resource).where(
                ResourceCourse.course_id == Course.id, ResourceCourse.resource_id == query.resource_id,
                resource_access_condition(user),
            ).exists())
        if query.search:
            pattern = search_pattern(query.search)
            conditions.append(or_(*(column.ilike(pattern, escape="\\") for column in
                                    (Course.title, Course.code, Course.section))))
        total = self.db.scalar(select(func.count(Course.id)).where(*conditions)) or 0
        rows = list(self.db.scalars(select(Course).where(*conditions).options(*self.loaders())
                                   .order_by(Course.created_at.desc(), Course.id.desc())
                                   .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total

    def counts(self, course_ids):
        if not course_ids:
            return {}
        result = {key: {"active_student_count": 0, "pending_enrollment_count": 0,
                        "resource_count": 0, "unresolved_question_count": 0,
                        "recent_views": 0, "recent_downloads": 0} for key in course_ids}
        rows = self.db.execute(select(CourseEnrollment.course_id, CourseEnrollment.status, func.count())
                               .join(User, User.id == CourseEnrollment.user_id)
                               .where(CourseEnrollment.course_id.in_(course_ids), User.is_active.is_(True),
                                      User.role == UserRole.STUDENT, CourseEnrollment.status.in_(["active", "pending"]))
                               .group_by(CourseEnrollment.course_id, CourseEnrollment.status))
        for course_id, state, count in rows:
            result[course_id]["active_student_count" if state == "active" else "pending_enrollment_count"] = count
        for course_id, count in self.db.execute(select(ResourceCourse.course_id, func.count())
                .join(Resource, Resource.id == ResourceCourse.resource_id)
                .where(ResourceCourse.course_id.in_(course_ids), Resource.status == ResourceStatus.APPROVED)
                .group_by(ResourceCourse.course_id)):
            result[course_id]["resource_count"] = count
        for course_id, count in self.db.execute(select(ResourceQuestion.course_id, func.count())
                .join(Resource, Resource.id == ResourceQuestion.resource_id)
                .where(ResourceQuestion.course_id.in_(course_ids), ResourceQuestion.status == "open",
                       Resource.status == ResourceStatus.APPROVED, Resource.visibility == "course",
                       select(ResourceCourse.resource_id).where(ResourceCourse.resource_id == Resource.id,
                           ResourceCourse.course_id == ResourceQuestion.course_id).exists(),
                       ResourceQuestion.is_hidden.is_(False)).group_by(ResourceQuestion.course_id)):
            result[course_id]["unresolved_question_count"] = count
        since = datetime.now(timezone.utc) - timedelta(days=7)
        for model, timestamp, label in ((ResourceViewHistory, ResourceViewHistory.viewed_at, "recent_views"),
                                        (DownloadHistory, DownloadHistory.downloaded_at, "recent_downloads")):
            rows = self.db.execute(select(ResourceCourse.course_id, func.count(model.id))
                .select_from(ResourceCourse).join(Resource, Resource.id == ResourceCourse.resource_id)
                .join(model, model.resource_id == Resource.id)
                .join(CourseEnrollment, (CourseEnrollment.course_id == ResourceCourse.course_id)
                      & (CourseEnrollment.user_id == model.user_id))
                .join(User, User.id == model.user_id)
                .where(ResourceCourse.course_id.in_(course_ids), Resource.status == ResourceStatus.APPROVED,
                       Resource.visibility == "course", CourseEnrollment.status == "active",
                       User.is_active.is_(True), User.role == UserRole.STUDENT, timestamp >= since)
                .group_by(ResourceCourse.course_id))
            for course_id, count in rows:
                result[course_id][label] = count
        return result

    def enrollment_states(self, user_id, course_ids):
        return dict(self.db.execute(select(CourseEnrollment.course_id, CourseEnrollment.status).where(
            CourseEnrollment.user_id == user_id, CourseEnrollment.course_id.in_(course_ids)
        )).all())

    def roster(self, course_id, query):
        conditions = [CourseEnrollment.course_id == course_id]
        if query.status:
            conditions.append(CourseEnrollment.status == query.status)
        if query.search:
            pattern = search_pattern(query.search)
            conditions.append(or_(User.full_name.ilike(pattern, escape="\\"), User.email.ilike(pattern, escape="\\")))
        total = self.db.scalar(select(func.count(CourseEnrollment.id)).join(User).where(*conditions)) or 0
        rows = list(self.db.scalars(select(CourseEnrollment).join(User).where(*conditions)
                .options(joinedload(CourseEnrollment.user))
                .order_by(func.lower(User.full_name), CourseEnrollment.id)
                .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total
