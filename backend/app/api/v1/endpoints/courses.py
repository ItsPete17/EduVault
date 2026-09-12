"""Course and academic-term endpoints; business rules live in services."""
from datetime import date
from typing import Annotated
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.rate_limit import enforce_join_rate_limit
from app.db.session import get_db
from app.models.user import User
from app.repositories.course import CourseRepository
from app.schemas.course import (
    CourseInput, CourseQuery, CourseRead, CourseUpdate, EnrollmentRead, EnrollmentUpdate,
    JoinCourse, Page, PageQuery, RosterQuery, StudentAdd, TermInput, TermRead, UserAssignment,
)
from app.schemas.teaching import OverrideInput, ScheduleInput, ScheduleRead, SessionRead
from app.services.course import CourseService
from app.services.schedule import ScheduleService

router = APIRouter()
Actor = Annotated[User, Depends(get_current_user)]


def get_course_service(db: Annotated[Session, Depends(get_db)]):
    return CourseService(CourseRepository(db))


Courses = Annotated[CourseService, Depends(get_course_service)]


@router.get("/academic-terms", response_model=Page[TermRead])
def terms(user: Actor, courses: Courses, query: Annotated[PageQuery, Query()]):
    rows, total = courses.courses.terms(query)
    return Page[TermRead].create([TermRead.model_validate(row) for row in rows], query, total)


@router.post("/academic-terms", response_model=TermRead, status_code=201)
def create_term(user: Actor, courses: Courses, data: TermInput):
    return courses.save_term(user, data)


@router.put("/academic-terms/{term_id}", response_model=TermRead)
def update_term(term_id: int, user: Actor, courses: Courses, data: TermInput):
    return courses.save_term(user, data, term_id)


@router.get("/courses", response_model=Page[CourseRead])
def list_courses(user: Actor, courses: Courses, query: Annotated[CourseQuery, Query()]):
    return courses.list(user, query)


@router.post("/courses", response_model=CourseRead, status_code=201)
def create_course(user: Actor, courses: Courses, data: CourseInput):
    return courses.create(user, data)


@router.post("/courses/join")
def join_course(user: Actor, courses: Courses, data: JoinCourse,
                _: Annotated[None, Depends(enforce_join_rate_limit)]):
    return courses.join(user, data)


@router.get("/courses/upcoming", response_model=list[SessionRead])
def upcoming(user: Actor, courses: Courses, start_date: date | None = None,
             days: int = Query(default=7, ge=1, le=31), limit: int = Query(default=20, ge=1, le=100)):
    return ScheduleService(courses).upcoming(user, start_date=start_date, days=days, limit=limit)


@router.get("/courses/{course_id}", response_model=CourseRead)
def course_detail(course_id: int, user: Actor, courses: Courses):
    return courses.detail(user, course_id)


@router.patch("/courses/{course_id}", response_model=CourseRead)
def update_course(course_id: int, user: Actor, courses: Courses, data: CourseUpdate):
    return courses.update(user, course_id, data)


@router.post("/courses/{course_id}/join-code")
def rotate_join_code(course_id: int, user: Actor, courses: Courses):
    return courses.rotate_code(user, course_id)


@router.post("/courses/{course_id}/instructors", response_model=CourseRead)
def assign_instructor(course_id: int, user: Actor, courses: Courses, data: UserAssignment):
    return courses.assign_instructor(user, course_id, data.user_id)


@router.delete("/courses/{course_id}/instructors/{user_id}", response_model=CourseRead)
def remove_instructor(course_id: int, user_id: int, user: Actor, courses: Courses):
    return courses.assign_instructor(user, course_id, user_id, active=False)


@router.get("/courses/{course_id}/students", response_model=Page[EnrollmentRead])
def roster(course_id: int, user: Actor, courses: Courses, query: Annotated[RosterQuery, Query()]):
    return courses.roster(user, course_id, query)


@router.post("/courses/{course_id}/students", response_model=EnrollmentRead, status_code=201)
def add_student(course_id: int, user: Actor, courses: Courses, data: StudentAdd):
    return courses.add_student(user, course_id, data)


@router.patch("/courses/{course_id}/students/{user_id}", response_model=EnrollmentRead)
def update_enrollment(course_id: int, user_id: int, user: Actor, courses: Courses, data: EnrollmentUpdate):
    return courses.change_enrollment(user, course_id, user_id, data)


@router.get("/courses/{course_id}/schedules", response_model=list[ScheduleRead])
def schedules(course_id: int, user: Actor, courses: Courses):
    return ScheduleService(courses).rules(user, course_id)


@router.post("/courses/{course_id}/schedules", response_model=ScheduleRead, status_code=201)
def create_schedule(course_id: int, user: Actor, courses: Courses, data: ScheduleInput):
    return ScheduleService(courses).save(user, course_id, data)


@router.put("/courses/{course_id}/schedules/{schedule_id}", response_model=ScheduleRead)
def update_schedule(course_id: int, schedule_id: int, user: Actor, courses: Courses, data: ScheduleInput):
    return ScheduleService(courses).save(user, course_id, data, schedule_id)


@router.delete("/courses/{course_id}/schedules/{schedule_id}", status_code=204)
def remove_schedule(course_id: int, schedule_id: int, user: Actor, courses: Courses):
    ScheduleService(courses).remove(user, course_id, schedule_id)
    return Response(status_code=204)


@router.put("/courses/{course_id}/schedules/{schedule_id}/override")
def override_schedule(course_id: int, schedule_id: int, user: Actor, courses: Courses, data: OverrideInput):
    return ScheduleService(courses).override(user, course_id, schedule_id, data)


@router.get("/courses/{course_id}/schedule", response_model=list[SessionRead])
def course_schedule(course_id: int, user: Actor, courses: Courses, start_date: date | None = None,
                    days: int = Query(default=14, ge=1, le=31)):
    return ScheduleService(courses).upcoming(user, start_date=start_date, days=days, course_id=course_id)
