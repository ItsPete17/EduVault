"""Every search is prefiltered in SQL. No global search followed by Python filtering."""
from datetime import timedelta
from sqlalchemy import and_, or_, func, select
from app.core.enums import UserRole
from app.core.identity_security import utcnow
from app.models.course import Course, CourseEnrollment, CourseInstructor, ResourceCourse
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.resource_view_history import ResourceViewHistory
from app.models.download_history import DownloadHistory
from app.models.saved_resource import SavedResource
from app.models.teaching import CourseAnnouncement, ResourceQuestion, ResourceQuestionReply
from app.models.user import User
from app.models.learning import ResourceKnowledgeDocument as Document, ResourceKnowledgeChunk as Chunk
from app.services.resource_access import course_access_condition, resource_access_condition


class AssistantRepository:
    def __init__(self, db, user, query):
        self.db, self.user, self.query = db, user, query

    def courses(self):
        conditions = [course_access_condition(self.user), Course.status == "active"]
        if self.query.course_id:
            conditions.append(Course.id == self.query.course_id)
        return select(Course.id).where(*conditions)

    def resource_conditions(self, *, personal_courses=False):
        conditions = [resource_access_condition(self.user, approved_only=True)]
        if self.user.role == UserRole.LECTURER:
            conditions.append(or_(Resource.uploader_id == self.user.id,
                select(ResourceCourse.resource_id).where(ResourceCourse.resource_id == Resource.id,
                    course_access_condition(self.user, ResourceCourse.course_id)).correlate(Resource).exists()))
        if self.query.resource_id:
            conditions.append(Resource.id == self.query.resource_id)
        if self.query.course_id:
            conditions.append(select(ResourceCourse.resource_id).where(
                ResourceCourse.resource_id == Resource.id, ResourceCourse.course_id == self.query.course_id).correlate(Resource).exists())
        elif personal_courses:
            conditions.append(or_(Resource.visibility == "public", select(ResourceCourse.resource_id).where(
                ResourceCourse.resource_id == Resource.id, ResourceCourse.course_id.in_(self.courses())).correlate(Resource).exists()))
        return conditions

    def chunks(self, terms, limit, *, overview=False):
        search = func.websearch_to_tsquery("simple", terms)
        conditions = self.resource_conditions() + [Document.status == "ready"]
        if not overview:
            conditions.append(Chunk.search_vector.op("@@")(search))
        rank = func.ts_rank_cd(Chunk.search_vector, search)
        statement = select(Chunk.id, Chunk.text, Chunk.source_locator, Resource.id.label("resource_id"),
            Resource.title, ResourceFile.id.label("file_id"), ResourceFile.original_filename)
        statement = statement.join(Document, Document.id == Chunk.knowledge_document_id).join(
            ResourceFile, ResourceFile.id == Document.resource_file_id).join(Resource, Resource.id == ResourceFile.resource_id)
        return self.db.execute(statement.where(*conditions).order_by(
            rank.desc() if not overview else Resource.approved_at.desc(), Resource.id, Chunk.chunk_index).limit(limit)).mappings().all()

    def resources(self, intent, limit=12):
        conditions = self.resource_conditions(personal_courses=True)
        viewed = select(ResourceViewHistory.id).where(ResourceViewHistory.resource_id == Resource.id,
            ResourceViewHistory.user_id == self.user.id).exists()
        downloaded = select(DownloadHistory.id).where(DownloadHistory.resource_id == Resource.id,
            DownloadHistory.user_id == self.user.id).exists()
        if intent == "unviewed_resources":
            conditions.append(~viewed)
        if intent == "undownloaded_resources":
            conditions.extend([~downloaded, select(ResourceFile.id).where(ResourceFile.resource_id == Resource.id).exists()])
        if intent == "saved_resources":
            conditions.append(select(SavedResource.id).where(SavedResource.resource_id == Resource.id,
                SavedResource.user_id == self.user.id).exists())
        if intent == "recent_resources":
            conditions.append(Resource.approved_at >= utcnow() - timedelta(days=7))
        course_title = select(Course.title).join(ResourceCourse, ResourceCourse.course_id == Course.id).where(
            ResourceCourse.resource_id == Resource.id, Course.id.in_(self.courses())).correlate(Resource).order_by(Course.id).limit(1).scalar_subquery()
        return self.db.execute(select(Resource.id, Resource.title, Resource.approved_at, course_title.label("course_title"), viewed.label("viewed"),
            downloaded.label("downloaded")).where(*conditions).order_by(
                viewed.asc() if intent == "study_recommendations" else Resource.approved_at.desc(),
                Resource.approved_at.desc(), Resource.id.desc()).limit(limit)).mappings().all()

    def announcements(self):
        return self.db.execute(select(CourseAnnouncement.id, CourseAnnouncement.course_id, CourseAnnouncement.title,
            CourseAnnouncement.body).where(CourseAnnouncement.course_id.in_(self.courses()),
            CourseAnnouncement.is_archived.is_(False)).order_by(CourseAnnouncement.is_pinned.desc(),
                CourseAnnouncement.created_at.desc(), CourseAnnouncement.id.desc()).limit(12)).mappings().all()

    def question_conditions(self):
        q = ResourceQuestion
        specific_course = and_(Resource.visibility == "course", q.course_id.in_(self.courses()),
            select(ResourceCourse.resource_id).where(ResourceCourse.resource_id == Resource.id,
                ResourceCourse.course_id == q.course_id).exists())
        public = and_(Resource.visibility == "public", q.course_id.is_(None))
        conditions = self.resource_conditions() + [q.is_hidden.is_(False), or_(specific_course, public)]
        if self.query.course_id:
            conditions.append(q.course_id == self.query.course_id)
        return conditions

    def questions(self, intent):
        q, reply = ResourceQuestion, ResourceQuestionReply
        conditions = self.question_conditions()
        if intent == "recent_question_replies":
            teacher = or_(User.role == UserRole.ADMIN, and_(User.role == UserRole.LECTURER,
                or_(and_(q.course_id.is_(None), Resource.uploader_id == User.id),
                    select(CourseInstructor.id).where(CourseInstructor.course_id == q.course_id,
                        CourseInstructor.user_id == User.id, CourseInstructor.is_active.is_(True)).exists())))
            conditions.extend([q.author_id == self.user.id, select(reply.id).join(User, User.id == reply.author_id).where(
                reply.question_id == q.id, reply.is_hidden.is_(False), User.is_active.is_(True), teacher).exists()])
        elif intent == "unanswered_questions":
            conditions.extend([q.status == "open", ~select(reply.id).where(reply.question_id == q.id,
                reply.is_hidden.is_(False)).exists()])
        # No author names, emails or roster data selected for provider use.
        return self.db.execute(select(q.id, q.resource_id, q.course_id, q.title, q.body, q.status)
            .join(Resource).where(*conditions).order_by(q.created_at.desc(), q.id.desc()).limit(12)).mappings().all()

    def engagement(self, intent):
        # Correlated SQL aggregates: current active student cohort, DISTINCT users.
        cohort = select(CourseEnrollment.user_id).join(User).where(CourseEnrollment.course_id == Course.id,
            CourseEnrollment.status == "active", User.is_active.is_(True), User.role == UserRole.STUDENT).correlate(Course)
        denominator = select(func.count()).select_from(CourseEnrollment).join(User).where(
            CourseEnrollment.course_id == Course.id, CourseEnrollment.status == "active",
            User.is_active.is_(True), User.role == UserRole.STUDENT).correlate(Course).scalar_subquery()
        counts = []
        for model in (ResourceViewHistory, DownloadHistory):
            counts.append(select(func.count(func.distinct(model.user_id))).where(
                model.resource_id == Resource.id, model.user_id.in_(cohort)).correlate(Resource, Course).scalar_subquery())
        base = select(Course.id.label("course_id"), Course.title.label("course_title"),
            Resource.id.label("resource_id"), Resource.title, denominator.label("students"),
            counts[0].label("viewers"), counts[1].label("downloaders")).select_from(Course).join(
                ResourceCourse, ResourceCourse.course_id == Course.id).join(Resource, Resource.id == ResourceCourse.resource_id).where(
                    Course.id.in_(self.courses()), *self.resource_conditions())
        rows = base.subquery()
        if intent == "course_engagement":
            rate = func.sum(rows.c.viewers) * 1.0 / func.nullif(func.sum(rows.c.students), 0)
            statement = select(rows.c.course_id, rows.c.course_title, rate.label("rate"),
                func.count().label("resources")).group_by(rows.c.course_id, rows.c.course_title).order_by(rate.asc().nulls_last(), rows.c.course_id)
        else:
            count = rows.c.viewers if intent == "low_view_resources" else rows.c.downloaders
            statement = select(rows).where(rows.c.students > 0, count * 2 < rows.c.students).order_by(count * 1.0 / rows.c.students, rows.c.resource_id)
        return self.db.execute(statement.limit(12)).mappings().all()
