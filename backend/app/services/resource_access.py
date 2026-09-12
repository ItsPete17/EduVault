"""Authoritative current resource policy, shared by scalar and SQL query paths."""
from sqlalchemy import and_, exists, false, or_, select, true
from sqlalchemy.orm import object_session
from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import ConflictError
from app.models.course import Course, CourseEnrollment, CourseInstructor, ResourceCourse
from app.models.resource import Resource
from app.models.user import User


def course_access_condition(user: User | None, course_id=Course.id):
    if user is None or not user.is_active:
        return false()
    if user.role == UserRole.ADMIN:
        return true()
    if user.role == UserRole.LECTURER:
        return exists(select(CourseInstructor.id).where(
            CourseInstructor.course_id == course_id,
            CourseInstructor.user_id == user.id,
            CourseInstructor.is_active.is_(True),
        ).correlate_except(CourseInstructor))
    return exists(select(CourseEnrollment.id).where(
        CourseEnrollment.course_id == course_id,
        CourseEnrollment.user_id == user.id,
        CourseEnrollment.status == "active",
    ).correlate_except(CourseEnrollment))


def resource_access_condition(user: User | None, *, approved_only: bool = False):
    audience = Resource.visibility == "public"
    if user is not None and user.is_active:
        if user.role == UserRole.ADMIN:
            return Resource.status == ResourceStatus.APPROVED if approved_only else true()
        course_access = exists(select(ResourceCourse.resource_id).where(
            ResourceCourse.resource_id == Resource.id,
            course_access_condition(user, ResourceCourse.course_id),
        ).correlate(Resource))
        audience = or_(audience, course_access)
        if user.role == UserRole.LECTURER:
            if not approved_only:
                return or_(Resource.uploader_id == user.id,
                           and_(Resource.status == ResourceStatus.APPROVED, audience))
            audience = or_(audience, Resource.uploader_id == user.id)
    return and_(Resource.status == ResourceStatus.APPROVED, audience)


def can_access_resource(resource: Resource, user: User | None, *, approved_only=False) -> bool:
    if user is not None and not user.is_active:
        user = None
    if approved_only and resource.status != ResourceStatus.APPROVED:
        return False
    if user and (user.role == UserRole.ADMIN or (
        user.role == UserRole.LECTURER and resource.uploader_id == user.id
    )):
        return True
    if resource.status != ResourceStatus.APPROVED:
        return False
    # Transient legacy test entities have not received their SQL default yet.
    if resource.visibility in {None, "public"}:
        return True
    session = object_session(resource)
    if session is None:
        return False
    return bool(session.scalar(select(Resource.id).where(
        Resource.id == resource.id, resource_access_condition(user, approved_only=approved_only)
    )))


def accessible_resource_ids(resources, user, *, approved_only=False) -> set[int]:
    """One bounded SQL authorization query for a page of history events."""
    resources = list(resources)
    if not resources:
        return set()
    session = object_session(resources[0])
    if session is None:
        return {row.id for row in resources if can_access_resource(row, user, approved_only=approved_only)}
    return set(session.scalars(select(Resource.id).where(
        Resource.id.in_({row.id for row in resources}),
        resource_access_condition(user, approved_only=approved_only),
    )))


def require_course_resource_mutation(resource: Resource, user: User) -> None:
    if user.role == UserRole.ADMIN or resource.visibility in {None, "public"}:
        return
    session = object_session(resource)
    if session is None:
        raise ConflictError("Course resource changes require a current teaching assignment")
    # Serialize teaching mutations against course archival and assignment changes.
    list(session.scalars(select(Course).join(ResourceCourse, ResourceCourse.course_id == Course.id)
        .where(ResourceCourse.resource_id == resource.id).order_by(Course.id).with_for_update(of=Course)))
    blocked = session.scalar(select(Course.id).join(
        ResourceCourse, ResourceCourse.course_id == Course.id
    ).where(
        ResourceCourse.resource_id == resource.id,
        or_(Course.status != "active", ~course_access_condition(user)),
    ).limit(1))
    if blocked is not None:
        raise ConflictError("An associated course is archived or no longer taught by you. Ask an administrator to review its audience.")
