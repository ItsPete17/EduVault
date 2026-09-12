from sqlalchemy import func, select
from sqlalchemy.orm import joinedload
from app.models.teaching import CourseAnnouncement, ResourceQuestion, ResourceQuestionReply
from app.models.resource import Resource
from app.models.course import Course, ResourceCourse
from app.core.enums import ResourceStatus
from app.repositories.course import search_pattern
from app.services.resource_access import course_access_condition, resource_access_condition


class TeachingRepository:
    def __init__(self, db):
        self.db = db

    def announcements(self, course_id, query, user=None):
        conditions = [CourseAnnouncement.is_archived.is_(False)]
        if course_id is not None:
            conditions.append(CourseAnnouncement.course_id == course_id)
        else:
            conditions.append(CourseAnnouncement.course_id.in_(select(Course.id).where(
                Course.status == "active", course_access_condition(user))))
        if query.search:
            conditions.append(CourseAnnouncement.title.ilike(search_pattern(query.search), escape="\\"))
        total = self.db.scalar(select(func.count(CourseAnnouncement.id)).where(*conditions)) or 0
        rows = list(self.db.scalars(select(CourseAnnouncement).where(*conditions)
            .options(joinedload(CourseAnnouncement.author))
            .order_by(CourseAnnouncement.is_pinned.desc(), CourseAnnouncement.created_at.desc(), CourseAnnouncement.id.desc())
            .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total

    def announcement(self, course_id, announcement_id):
        return self.db.scalar(select(CourseAnnouncement).where(
            CourseAnnouncement.id == announcement_id, CourseAnnouncement.course_id == course_id,
            CourseAnnouncement.is_archived.is_(False)).options(joinedload(CourseAnnouncement.author)))

    def resource(self, resource_id):
        return self.db.get(Resource, resource_id)

    def question(self, question_id):
        return self.db.scalar(select(ResourceQuestion).where(ResourceQuestion.id == question_id)
                              .options(joinedload(ResourceQuestion.author), joinedload(ResourceQuestion.resource)))

    def questions(self, user, query, *, resource_id=None, course_id=None, across_courses=False):
        conditions = [resource_access_condition(user)]
        if resource_id is not None:
            conditions.append(ResourceQuestion.resource_id == resource_id)
        if across_courses:
            conditions.extend([ResourceQuestion.course_id.in_(select(Course.id).where(
                Course.status == "active", course_access_condition(user))),
                Resource.status == ResourceStatus.APPROVED, Resource.visibility == "course",
                ResourceQuestion.is_hidden.is_(False),
                select(ResourceCourse.resource_id).where(ResourceCourse.resource_id == Resource.id,
                    ResourceCourse.course_id == ResourceQuestion.course_id).exists()])
        else:
            conditions.append(ResourceQuestion.course_id == course_id if course_id is not None else ResourceQuestion.course_id.is_(None))
        if not across_courses and course_id is not None:
            conditions.extend([Resource.visibility == "course", select(ResourceCourse.resource_id).where(
                ResourceCourse.resource_id == Resource.id, ResourceCourse.course_id == course_id).exists()])
        elif not across_courses:
            conditions.append(Resource.visibility == "public")
        if query.status:
            conditions.append(ResourceQuestion.status == query.status)
        if query.search:
            conditions.extend([ResourceQuestion.is_hidden.is_(False),
                               ResourceQuestion.title.ilike(search_pattern(query.search), escape="\\")])
        if query.unanswered:
            conditions.append(~select(ResourceQuestionReply.id).where(
                ResourceQuestionReply.question_id == ResourceQuestion.id,
                ResourceQuestionReply.is_hidden.is_(False)).exists())
        counts = select(ResourceQuestionReply.question_id, func.count().label("count")).group_by(
            ResourceQuestionReply.question_id).subquery()
        total = self.db.scalar(select(func.count(ResourceQuestion.id)).join(Resource).where(*conditions)) or 0
        rows = self.db.execute(select(ResourceQuestion, func.coalesce(counts.c.count, 0))
            .join(Resource).outerjoin(counts, counts.c.question_id == ResourceQuestion.id)
            .options(joinedload(ResourceQuestion.author)).where(*conditions)
            .order_by(ResourceQuestion.is_pinned.desc(), ResourceQuestion.created_at.desc(), ResourceQuestion.id.desc())
            .offset((query.page - 1) * query.size).limit(query.size)).all()
        return rows, total

    def replies(self, question_id, query):
        condition = ResourceQuestionReply.question_id == question_id
        total = self.db.scalar(select(func.count(ResourceQuestionReply.id)).where(condition)) or 0
        rows = list(self.db.scalars(select(ResourceQuestionReply).where(condition)
            .options(joinedload(ResourceQuestionReply.author))
            .order_by(ResourceQuestionReply.created_at, ResourceQuestionReply.id)
            .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total

    def reply(self, reply_id):
        return self.db.scalar(select(ResourceQuestionReply).where(ResourceQuestionReply.id == reply_id)
                              .options(joinedload(ResourceQuestionReply.author)))
