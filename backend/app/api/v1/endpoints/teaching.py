from typing import Annotated
from fastapi import APIRouter, Depends, Query, Response
from app.api.v1.endpoints.courses import Actor, Courses
from app.core.rate_limit import enforce_question_rate_limit
from app.schemas.course import Page, PageQuery
from app.schemas.course_analytics import ResourceEngagementRead, StudentEngagementQuery, StudentEngagementRead
from app.schemas.teaching import (
    AnnouncementInput, AnnouncementRead, NotificationRead, QuestionEdit, QuestionInput,
    QuestionModeration, QuestionQuery, QuestionRead, ReplyInput, ReplyRead,
)
from app.services.teaching import TeachingService
from app.services.notification import NotificationService
from app.services.course_analytics import CourseAnalyticsService

router = APIRouter()


@router.get("/courses/announcements", response_model=Page[AnnouncementRead])
def announcement_feed(user: Actor, courses: Courses, query: Annotated[PageQuery, Query()]):
    return TeachingService(courses).announcement_feed(user, query)


@router.get("/courses/attention", response_model=Page[QuestionRead])
def teaching_attention(user: Actor, courses: Courses, query: Annotated[QuestionQuery, Query()]):
    return TeachingService(courses).attention(user, query)


@router.get("/courses/summary")
def course_summary(user: Actor, courses: Courses):
    return CourseAnalyticsService(courses).repo.summary(user)


@router.get("/courses/{course_id}/announcements", response_model=Page[AnnouncementRead])
def announcements(course_id: int, user: Actor, courses: Courses, query: Annotated[PageQuery, Query()]):
    return TeachingService(courses).announcements(user, course_id, query)


@router.post("/courses/{course_id}/announcements", response_model=AnnouncementRead, status_code=201)
def create_announcement(course_id: int, user: Actor, courses: Courses, data: AnnouncementInput):
    return TeachingService(courses).save_announcement(user, course_id, data)


@router.put("/courses/{course_id}/announcements/{announcement_id}", response_model=AnnouncementRead)
def update_announcement(course_id: int, announcement_id: int, user: Actor, courses: Courses, data: AnnouncementInput):
    return TeachingService(courses).save_announcement(user, course_id, data, announcement_id)


@router.delete("/courses/{course_id}/announcements/{announcement_id}", status_code=204)
def archive_announcement(course_id: int, announcement_id: int, user: Actor, courses: Courses):
    TeachingService(courses).archive_announcement(user, course_id, announcement_id)
    return Response(status_code=204)


@router.get("/resources/{resource_id}/questions", response_model=Page[QuestionRead])
def questions(resource_id: int, user: Actor, courses: Courses, query: Annotated[QuestionQuery, Query()]):
    return TeachingService(courses).questions(user, resource_id, query)


@router.get("/courses/{course_id}/questions", response_model=Page[QuestionRead])
def course_questions(course_id: int, user: Actor, courses: Courses, query: Annotated[QuestionQuery, Query()]):
    return TeachingService(courses).course_questions(user, course_id, query)


@router.post("/resources/{resource_id}/questions", status_code=201)
def ask_question(resource_id: int, user: Actor, courses: Courses, data: QuestionInput,
                 _: Annotated[None, Depends(enforce_question_rate_limit)]):
    return TeachingService(courses).ask(user, resource_id, data)


@router.put("/questions/{question_id}", status_code=204)
def edit_question(question_id: int, user: Actor, courses: Courses, data: QuestionEdit):
    TeachingService(courses).edit_question(user, question_id, data)
    return Response(status_code=204)


@router.patch("/questions/{question_id}", status_code=204)
def moderate_question(question_id: int, user: Actor, courses: Courses, data: QuestionModeration):
    TeachingService(courses).moderate(user, question_id, data)
    return Response(status_code=204)


@router.get("/questions/{question_id}/replies", response_model=Page[ReplyRead])
def replies(question_id: int, user: Actor, courses: Courses, query: Annotated[PageQuery, Query()]):
    return TeachingService(courses).replies(user, question_id, query)


@router.post("/questions/{question_id}/replies", status_code=201)
def add_reply(question_id: int, user: Actor, courses: Courses, data: ReplyInput,
              _: Annotated[None, Depends(enforce_question_rate_limit)]):
    return TeachingService(courses).reply(user, question_id, data)


@router.put("/replies/{reply_id}", status_code=204)
def edit_reply(reply_id: int, user: Actor, courses: Courses, data: ReplyInput):
    TeachingService(courses).edit_reply(user, reply_id, data)
    return Response(status_code=204)


@router.delete("/replies/{reply_id}", status_code=204)
def remove_reply(reply_id: int, user: Actor, courses: Courses):
    TeachingService(courses).edit_reply(user, reply_id, remove=True)
    return Response(status_code=204)


@router.get("/notifications", response_model=Page[NotificationRead])
def notifications(user: Actor, courses: Courses, query: Annotated[PageQuery, Depends()], unread_only: bool = False):
    return NotificationService(courses.courses.db).list(user, query, unread_only)


@router.get("/notifications/unread-count")
def unread_count(user: Actor, courses: Courses):
    return {"count": NotificationService(courses.courses.db).repo.unread(user.id)}


@router.post("/notifications/read-all", status_code=204)
def read_all(user: Actor, courses: Courses):
    NotificationService(courses.courses.db).mark(user)
    return Response(status_code=204)


@router.patch("/notifications/{notification_id}/read", status_code=204)
def read_notification(notification_id: int, user: Actor, courses: Courses):
    NotificationService(courses.courses.db).mark(user, notification_id)
    return Response(status_code=204)


@router.get("/courses/{course_id}/analytics")
def course_analytics(course_id: int, user: Actor, courses: Courses):
    return CourseAnalyticsService(courses).metrics(user, course_id)


@router.get("/courses/{course_id}/analytics/resources", response_model=Page[ResourceEngagementRead])
def course_resource_analytics(course_id: int, user: Actor, courses: Courses, query: Annotated[PageQuery, Query()]):
    return CourseAnalyticsService(courses).resources(user, course_id, query)


@router.get("/courses/{course_id}/resources/{resource_id}/engagement", response_model=Page[StudentEngagementRead])
def student_engagement(course_id: int, resource_id: int, user: Actor, courses: Courses,
                       query: Annotated[StudentEngagementQuery, Query()]):
    return CourseAnalyticsService(courses).students(user, course_id, resource_id, query)
