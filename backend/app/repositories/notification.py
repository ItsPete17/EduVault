"""Notification writes participate in the originating domain transaction."""
from datetime import datetime, timezone
from sqlalchemy import func, insert, literal, or_, select, update
from app.core.enums import UserRole
from app.models.course import Course, CourseEnrollment, CourseInstructor, ResourceCourse
from app.models.resource import Resource
from app.services.resource_access import course_access_condition, resource_access_condition
from app.models.teaching import Notification
from app.models.user import User

NOTICE_TEXT = {
    "email_verified": ("Email verified", "Your account email was verified."),
    "password_reset": ("Password reset", "Your password was reset and all sessions were signed out."),
    "password_changed": ("Password changed", "Your password was changed. Other sessions were signed out."),
    "sessions_revoked": ("Sessions signed out", "One or more account sessions were signed out."),
    "google_connected": ("Google connected", "A Google sign-in method was connected to your account."),
    "google_disconnected": ("Google disconnected", "Google sign-in was disconnected from your account."),
    "lecturer_request_new": ("Lecturer request", "A new Lecturer access request needs administrative review."),
    "lecturer_request_approved": ("Lecturer access approved", "Your Lecturer access request was approved. Course assignments remain separate."),
    "lecturer_request_rejected": ("Lecturer access reviewed", "Your Lecturer access request was declined. View your request for the review reason."),
    "enrollment_pending": ("Enrollment request", "A student requested access to a class you teach."),
    "enrollment_active": ("Class enrollment approved", "You now have access to the class."),
    "enrollment_removed": ("Class enrollment updated", "Your request was declined or your enrollment was removed. Contact an instructor if needed."),
    "announcement": ("New class announcement", "Your instructor published a class announcement."),
    "resource_approved": ("Resource approved", "A resource is now approved. Open it to view the current details."),
    "resource_rejected": ("Resource needs revision", "An administrator requested changes to your resource."),
    "question": ("New learning question", "A student posted a question in your teaching workspace."),
    "reply": ("New question reply", "An instructor replied to your learning question."),
    "resolved": ("Question resolved", "An instructor marked your question resolved."),
}


def notify_user(db, user_id, kind, *, actor_id=None, course_id=None, resource_id=None, question_id=None):
    if user_id == actor_id:
        return
    title, message = NOTICE_TEXT[kind]
    db.add(Notification(user_id=user_id, type=kind, title=title, message=message,
                        course_id=course_id, resource_id=resource_id, question_id=question_id))


def notify_selection(db, recipients, kind, *, course_id=None, resource_id=None, question_id=None):
    title, message = NOTICE_TEXT[kind]
    recipients = recipients.distinct().subquery()
    statement = select(recipients.c.user_id, literal(kind), literal(title), literal(message),
                       literal(course_id), literal(resource_id), literal(question_id))
    db.execute(insert(Notification).from_select(
        ["user_id", "type", "title", "message", "course_id", "resource_id", "question_id"], statement))


def notify_course(db, course_id, kind, *, instructors=False, actor_id=None, resource_id=None, question_id=None):
    membership = CourseInstructor if instructors else CourseEnrollment
    state = membership.is_active.is_(True) if instructors else membership.status == "active"
    recipients = select(membership.user_id.label("user_id")).join(User, User.id == membership.user_id).where(
        membership.course_id == course_id, state, User.is_active.is_(True),
        User.role == (UserRole.LECTURER if instructors else UserRole.STUDENT))
    if actor_id is not None:
        recipients = recipients.where(User.id != actor_id)
    notify_selection(db, recipients, kind, course_id=course_id, resource_id=resource_id, question_id=question_id)


def notify_resource_approval(db, resource, review):
    kind = "resource_approved" if review.decision == "approved" else "resource_rejected"
    notify_user(db, resource.uploader_id, kind, actor_id=review.reviewer_id, resource_id=resource.id)
    if review.decision == "approved" and resource.visibility == "course":
        recipients = (select(CourseEnrollment.user_id.label("user_id"))
            .join(ResourceCourse, ResourceCourse.course_id == CourseEnrollment.course_id)
            .join(User, User.id == CourseEnrollment.user_id)
            .where(ResourceCourse.resource_id == resource.id, CourseEnrollment.status == "active",
                   User.role == UserRole.STUDENT, User.is_active.is_(True)))
        notify_selection(db, recipients, kind, resource_id=resource.id)


class NotificationRepository:
    def __init__(self, db):
        self.db = db

    def accessible_targets(self, user, notification_ids):
        course_allowed = select(Course.id).where(Course.id == Notification.course_id, course_access_condition(user)).exists()
        resource_allowed = select(Resource.id).where(Resource.id == Notification.resource_id, resource_access_condition(user)).exists()
        return set(self.db.scalars(select(Notification.id).where(
            Notification.user_id == user.id, Notification.id.in_(notification_ids),
            or_(Notification.course_id.is_(None), course_allowed),
            or_(Notification.resource_id.is_(None), resource_allowed),
        )))

    def list_for_user(self, user_id, query, unread_only=False):
        conditions = [Notification.user_id == user_id]
        if unread_only:
            conditions.append(Notification.read_at.is_(None))
        total = self.db.scalar(select(func.count(Notification.id)).where(*conditions)) or 0
        rows = list(self.db.scalars(select(Notification).where(*conditions)
                    .order_by(Notification.created_at.desc(), Notification.id.desc())
                    .offset((query.page - 1) * query.size).limit(query.size)))
        return rows, total

    def unread(self, user_id):
        return self.db.scalar(select(func.count(Notification.id)).where(
            Notification.user_id == user_id, Notification.read_at.is_(None))) or 0

    def mark_read(self, user_id, notification_id=None):
        conditions = [Notification.user_id == user_id]
        if notification_id is not None:
            conditions.append(Notification.id == notification_id)
        found = self.db.scalar(select(Notification.id).where(*conditions).limit(1))
        if notification_id is not None and found is None:
            return False
        self.db.execute(update(Notification).where(*conditions, Notification.read_at.is_(None))
                        .values(read_at=datetime.now(timezone.utc)))
        self.db.commit()
        return True
