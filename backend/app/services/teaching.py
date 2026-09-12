from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.teaching import CourseAnnouncement, ResourceQuestion, ResourceQuestionReply
from app.repositories.notification import notify_course, notify_user
from app.repositories.teaching import TeachingRepository
from app.schemas.course import Page
from app.schemas.teaching import AnnouncementRead, PostAuthor, QuestionRead, ReplyRead
from app.services.resource_access import can_access_resource


class TeachingService:
    def __init__(self, courses):
        self.courses = courses
        self.repo = TeachingRepository(courses.courses.db)

    @staticmethod
    def announcement_read(row):
        return AnnouncementRead(id=row.id, course_id=row.course_id, title=row.title, body=row.body,
                                is_pinned=row.is_pinned, author=PostAuthor.model_validate(row.author),
                                created_at=row.created_at, updated_at=row.updated_at)

    def announcements(self, user, course_id, query):
        self.courses.require(user, course_id)
        rows, total = self.repo.announcements(course_id, query)
        return Page[AnnouncementRead].create([self.announcement_read(row) for row in rows], query, total)

    def announcement_feed(self, user, query):
        rows, total = self.repo.announcements(None, query, user=user)
        return Page[AnnouncementRead].create([self.announcement_read(row) for row in rows], query, total)

    def attention(self, user, query):
        if user.role not in {UserRole.LECTURER, UserRole.ADMIN}:
            raise ForbiddenError("Teaching attention is restricted to instructors and administrators")
        rows, total = self.repo.questions(user, query, across_courses=True)
        return Page[QuestionRead].create([
            self.question_read(user, row, count, True) for row, count in rows
        ], query, total)

    def save_announcement(self, user, course_id, data, announcement_id=None):
        self.courses.require(user, course_id, manage=True, write=True)
        row = self.repo.announcement(course_id, announcement_id) if announcement_id else CourseAnnouncement(
            course_id=course_id, author_id=user.id, is_archived=False)
        if row is None:
            raise NotFoundError("Announcement not found")
        for key, value in data.model_dump().items():
            setattr(row, key, value)
        if announcement_id is None:
            notify_course(self.repo.db, course_id, "announcement", actor_id=user.id)
        self.courses.courses.commit(row)
        return self.announcement_read(row)

    def archive_announcement(self, user, course_id, announcement_id):
        self.courses.require(user, course_id, manage=True, write=True)
        row = self.repo.announcement(course_id, announcement_id)
        if row is None:
            raise NotFoundError("Announcement not found")
        row.is_archived = True
        self.courses.courses.commit(row)

    def context(self, user, resource_id, course_id, *, write=False):
        resource = self.repo.resource(resource_id)
        if resource is None or not can_access_resource(resource, user):
            raise NotFoundError("Resource discussion not found")
        if resource.visibility == "course":
            if course_id is None or not any(course.id == course_id for course in resource.courses):
                raise NotFoundError("Resource discussion not found")
        elif course_id is not None:
            # Public discussions deliberately use a global authenticated context.
            raise NotFoundError("Resource discussion not found")
        course = self.courses.require(user, course_id, write=write) if course_id else None
        if write and resource.status != ResourceStatus.APPROVED:
            raise ConflictError("Questions and replies require a currently approved resource")
        moderator = user.role == UserRole.ADMIN or (
            self.courses.is_manager(user, course) if course else
            user.role == UserRole.LECTURER and resource.uploader_id == user.id
        )
        return resource, moderator, course

    def question_read(self, user, row, count, moderator, *, read_only=False):
        return QuestionRead(
            id=row.id, resource_id=row.resource_id, course_id=row.course_id,
            title="Removed question" if row.is_hidden else row.title,
            body="This post was removed." if row.is_hidden else row.body,
            status=row.status, is_pinned=row.is_pinned, is_hidden=row.is_hidden,
            author=PostAuthor.model_validate(row.author), reply_count=count,
            can_moderate=moderator and not read_only,
            can_edit=row.author_id == user.id and row.status == "open" and not row.is_hidden and not read_only,
            created_at=row.created_at, updated_at=row.updated_at,
        )

    def questions(self, user, resource_id, query):
        _, moderator, course = self.context(user, resource_id, query.course_id)
        rows, total = self.repo.questions(user, query, resource_id=resource_id, course_id=query.course_id)
        return Page[QuestionRead].create([
            self.question_read(user, row, count, moderator, read_only=bool(course and course.status == "archived"))
            for row, count in rows], query, total)

    def course_questions(self, user, course_id, query):
        course = self.courses.require(user, course_id)
        rows, total = self.repo.questions(user, query, course_id=course_id)
        moderator = self.courses.is_manager(user, course)
        return Page[QuestionRead].create([
            self.question_read(user, row, count, moderator, read_only=course.status == "archived")
            for row, count in rows], query, total)

    def ask(self, user, resource_id, data):
        resource, _, _ = self.context(user, resource_id, data.course_id, write=True)
        row = ResourceQuestion(resource_id=resource_id, course_id=data.course_id, author_id=user.id,
                               title=data.title, body=data.body, status="open", is_pinned=False, is_hidden=False)
        self.repo.db.add(row)
        self.repo.db.flush()
        if data.course_id:
            notify_course(self.repo.db, data.course_id, "question", instructors=True,
                          actor_id=user.id, resource_id=resource_id, question_id=row.id)
        else:
            notify_user(self.repo.db, resource.uploader_id, "question", actor_id=user.id,
                        resource_id=resource_id, question_id=row.id)
        self.courses.courses.commit(row)
        return {"id": row.id}

    def require_question(self, user, question_id, *, write=False):
        row = self.repo.question(question_id)
        if row is None:
            raise NotFoundError("Question not found")
        _, moderator, course = self.context(user, row.resource_id, row.course_id, write=write)
        return row, moderator, course

    def edit_question(self, user, question_id, data):
        row, _, _ = self.require_question(user, question_id, write=True)
        if row.author_id != user.id or row.status != "open" or row.is_hidden:
            raise ForbiddenError("Only the author can edit an open, visible question")
        row.title, row.body = data.title, data.body
        self.courses.courses.commit(row)

    def moderate(self, user, question_id, data):
        row, moderator, _ = self.require_question(user, question_id, write=True)
        if not moderator:
            raise ForbiddenError("Only the course instructor, public resource owner, or administrator can moderate")
        if data.status == "resolved" and row.status != "resolved":
            notify_user(self.repo.db, row.author_id, "resolved", actor_id=user.id,
                        course_id=row.course_id, resource_id=row.resource_id, question_id=row.id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(row, key, value)
        self.courses.courses.commit(row)

    def replies(self, user, question_id, query):
        question, _, course = self.require_question(user, question_id)
        rows, total = self.repo.replies(question_id, query)
        return Page[ReplyRead].create([ReplyRead(
            id=row.id, question_id=row.question_id, body="This post was removed." if row.is_hidden else row.body,
            is_hidden=row.is_hidden, author=PostAuthor.model_validate(row.author),
            can_edit=row.author_id == user.id and question.status == "open" and not row.is_hidden
                and not (course and course.status == "archived"),
            created_at=row.created_at, updated_at=row.updated_at,
        ) for row in rows], query, total)

    def reply(self, user, question_id, data):
        question, moderator, _ = self.require_question(user, question_id, write=True)
        if question.is_hidden:
            raise ConflictError("Removed questions cannot receive replies")
        row = ResourceQuestionReply(question_id=question_id, author_id=user.id, body=data.body, is_hidden=False)
        if moderator:
            notify_user(self.repo.db, question.author_id, "reply", actor_id=user.id,
                        course_id=question.course_id, resource_id=question.resource_id, question_id=question_id)
        self.courses.courses.commit(row)
        return {"id": row.id}

    def edit_reply(self, user, reply_id, data=None, *, remove=False):
        row = self.repo.reply(reply_id)
        if row is None:
            raise NotFoundError("Reply not found")
        question, moderator, _ = self.require_question(user, row.question_id, write=True)
        if remove:
            if not moderator and row.author_id != user.id:
                raise ForbiddenError("You cannot remove this reply")
            row.is_hidden = True
        else:
            if row.author_id != user.id or row.is_hidden or question.status != "open":
                raise ForbiddenError("Only the author can edit a visible reply on an open question")
            row.body = data.body
        self.courses.courses.commit(row)
