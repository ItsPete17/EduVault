from sqlalchemy import func, select
from app.core.enums import ResourceStatus, UserRole
from app.models.course import AcademicTerm, Course, CourseEnrollment, ResourceCourse
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_view_history import ResourceViewHistory
from app.models.teaching import CourseAnnouncement, ResourceQuestion
from app.models.user import User
from app.models.learning import MediaProgress
from app.models.resource_file import ResourceFile
from app.repositories.course import search_pattern
from app.services.resource_access import course_access_condition


class CourseAnalyticsRepository:
    def __init__(self, db):
        self.db = db

    @staticmethod
    def student_ids(course_id):
        return select(CourseEnrollment.user_id).join(User).where(
            CourseEnrollment.course_id == course_id, CourseEnrollment.status == "active",
            User.is_active.is_(True), User.role == UserRole.STUDENT)

    @staticmethod
    def resource_ids(course_id):
        return select(ResourceCourse.resource_id).join(Resource).where(
            ResourceCourse.course_id == course_id, Resource.status == ResourceStatus.APPROVED,
            Resource.visibility == "course")

    def active_students(self, course_id):
        return self.db.scalar(select(func.count()).select_from(self.student_ids(course_id).subquery())) or 0

    def has_resource(self, course_id, resource_id):
        return bool(self.db.scalar(select(Resource.id).where(Resource.id == resource_id,
                              Resource.id.in_(self.resource_ids(course_id)))))

    def totals(self, course_id, month_start):
        result = {"active_students": self.active_students(course_id),
                  "resource_count": self.db.scalar(select(func.count()).select_from(self.resource_ids(course_id).subquery())) or 0}
        for model, field, label in ((ResourceViewHistory, ResourceViewHistory.viewed_at, "views"),
                                    (DownloadHistory, DownloadHistory.downloaded_at, "downloads")):
            total, unique, monthly = self.db.execute(select(
                func.count(model.id), func.count(func.distinct(model.user_id)),
                func.count(model.id).filter(field >= month_start),
            ).where(model.user_id.in_(self.student_ids(course_id)),
                    model.resource_id.in_(self.resource_ids(course_id)))).one()
            result["total_" + label] = total
            result["unique_student_" + ("viewers" if label == "views" else "downloaders")] = unique
            result[label + "_this_month"] = monthly
            count = func.count(model.id).label("count")
            result["top_" + label] = [dict(row) for row in self.db.execute(
                select(Resource.id.label("resource_id"), Resource.title, count)
                .join(model, model.resource_id == Resource.id)
                .where(Resource.id.in_(self.resource_ids(course_id)), model.user_id.in_(self.student_ids(course_id)))
                .group_by(Resource.id).order_by(count.desc(), Resource.id).limit(5)).mappings()]
        result["unresolved_question_count"] = self.db.scalar(select(func.count(ResourceQuestion.id)).where(
            ResourceQuestion.course_id == course_id, ResourceQuestion.status == "open",
            ResourceQuestion.is_hidden.is_(False), ResourceQuestion.resource_id.in_(self.resource_ids(course_id)))) or 0
        result["announcement_count"] = self.db.scalar(select(func.count(CourseAnnouncement.id)).where(
            CourseAnnouncement.course_id == course_id, CourseAnnouncement.is_archived.is_(False))) or 0
        result.update(self.video_totals(course_id))
        return result

    def video_totals(self, course_id, resource_id=None):
        conditions = [MediaProgress.user_id.in_(self.student_ids(course_id)),
            ResourceFile.resource_id.in_(self.resource_ids(course_id)), ResourceFile.extension == "mp4"]
        if resource_id:
            conditions.append(ResourceFile.resource_id == resource_id)
        started, completed = self.db.execute(select(func.count(func.distinct(MediaProgress.user_id)),
            func.count(func.distinct(MediaProgress.user_id)).filter(MediaProgress.completed_at.is_not(None)))
            .join(ResourceFile, ResourceFile.id == MediaProgress.resource_file_id).where(*conditions)).one()
        return {"video_started_students": started, "video_completed_students": completed}

    def resources(self, course_id, query):
        subqueries = []
        for model in (ResourceViewHistory, DownloadHistory):
            subqueries.append(select(model.resource_id.label("resource_id"),
                func.count(model.id).label("total"), func.count(func.distinct(model.user_id)).label("unique_count"))
                .where(model.user_id.in_(self.student_ids(course_id)))
                .group_by(model.resource_id).subquery())
        views, downloads = subqueries
        conditions = [Resource.id.in_(self.resource_ids(course_id))]
        if query.search:
            conditions.append(Resource.title.ilike(search_pattern(query.search), escape="\\"))
        total = self.db.scalar(select(func.count(Resource.id)).where(*conditions)) or 0
        rows = self.db.execute(select(Resource.id, Resource.title,
            func.coalesce(views.c.total, 0), func.coalesce(views.c.unique_count, 0),
            func.coalesce(downloads.c.total, 0), func.coalesce(downloads.c.unique_count, 0))
            .outerjoin(views, views.c.resource_id == Resource.id)
            .outerjoin(downloads, downloads.c.resource_id == Resource.id)
            .where(*conditions).order_by(func.lower(Resource.title), Resource.id)
            .offset((query.page - 1) * query.size).limit(query.size)).all()
        return rows, total

    def students(self, course_id, resource_id, query):
        aggregates = []
        for model, timestamp in ((ResourceViewHistory, ResourceViewHistory.viewed_at),
                                  (DownloadHistory, DownloadHistory.downloaded_at)):
            aggregates.append(select(model.user_id.label("user_id"), func.count(model.id).label("count"),
                func.max(timestamp).label("last")).where(model.resource_id == resource_id)
                .group_by(model.user_id).subquery())
        views, downloads = aggregates
        view_count, download_count = func.coalesce(views.c.count, 0), func.coalesce(downloads.c.count, 0)
        conditions = [User.id.in_(self.student_ids(course_id))]
        if query.search:
            pattern = search_pattern(query.search)
            conditions.append(User.full_name.ilike(pattern, escape="\\") | User.email.ilike(pattern, escape="\\"))
        if query.status:
            conditions.append({"viewed": view_count > 0, "not_viewed": view_count == 0,
                               "downloaded": download_count > 0, "not_downloaded": download_count == 0}[query.status])
        base = select(User.id.label("user_id"), User.full_name, User.email, view_count.label("view_count"),
                      download_count.label("download_count"), views.c.last.label("last_viewed_at"),
                      downloads.c.last.label("last_downloaded_at")).outerjoin(views, views.c.user_id == User.id
                      ).outerjoin(downloads, downloads.c.user_id == User.id).where(*conditions)
        total = self.db.scalar(select(func.count()).select_from(base.subquery())) or 0
        rows = self.db.execute(base.order_by(func.lower(User.full_name), User.id)
                .offset((query.page - 1) * query.size).limit(query.size)).mappings().all()
        return [dict(row) for row in rows], total

    def summary(self, user):
        allowed = select(Course.id).where(course_access_condition(user), Course.status == "active")
        student_conditions = [CourseEnrollment.course_id.in_(allowed), CourseEnrollment.status == "active",
                              User.role == UserRole.STUDENT, User.is_active.is_(True)]
        if user.role == UserRole.STUDENT:
            student_conditions.append(User.id == user.id)
        result = {
            "active_courses": self.db.scalar(select(func.count()).select_from(allowed.subquery())) or 0,
            "active_students": self.db.scalar(select(func.count(func.distinct(User.id))).join(
                CourseEnrollment, CourseEnrollment.user_id == User.id).where(*student_conditions)) or 0,
            "pending_enrollments": 0,
            "unresolved_questions": 0,
        }
        if user.role != UserRole.STUDENT:
            result["pending_enrollments"] = self.db.scalar(select(func.count(CourseEnrollment.id))
                .join(User).where(CourseEnrollment.course_id.in_(allowed), CourseEnrollment.status == "pending",
                                 User.is_active.is_(True), User.role == UserRole.STUDENT)) or 0
            result["unresolved_questions"] = self.db.scalar(select(func.count(ResourceQuestion.id)).where(
                ResourceQuestion.course_id.in_(allowed), ResourceQuestion.status == "open",
                ResourceQuestion.resource_id.in_(select(ResourceCourse.resource_id).join(Resource).where(
                    ResourceCourse.course_id == ResourceQuestion.course_id, Resource.status == ResourceStatus.APPROVED,
                    Resource.visibility == "course")),
                ResourceQuestion.is_hidden.is_(False))) or 0
        if user.role == UserRole.ADMIN:
            result["active_terms"] = self.db.scalar(select(func.count(AcademicTerm.id)).where(AcademicTerm.is_active.is_(True))) or 0
            result["courses_by_term"] = [dict(row) for row in self.db.execute(
                select(AcademicTerm.id, AcademicTerm.name, func.count(Course.id).label("count"))
                .join(Course, Course.academic_term_id == AcademicTerm.id).group_by(AcademicTerm.id)
                .order_by(AcademicTerm.start_date.desc()).limit(12)).mappings()]
        return result
