import secrets
from app.core.enums import UserRole
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.course import AcademicTerm, Course, CourseEnrollment, CourseInstructor
from app.repositories.course import CourseRepository
from app.repositories.notification import notify_course, notify_user
from app.schemas.course import CourseInput, CourseRead, EnrollmentRead, InstructorRead, Page, TermRead
from app.schemas.catalog import SubjectSummary


def require_admin(user):
    if not user.is_active or user.role != UserRole.ADMIN:
        raise ForbiddenError("Only an active administrator can perform this action")


class CourseService:
    def __init__(self, courses: CourseRepository):
        self.courses = courses

    def require(self, user, course_id, *, manage=False, write=False, lock=False):
        if not user.is_active:
            raise ForbiddenError("An active account is required")
        course = self.courses.get(course_id, lock=write or lock)
        if course is None:
            raise NotFoundError("Class not found")
        manager = self.is_manager(user, course)
        member = self.courses.enrollment(course_id, user.id) if user.role == UserRole.STUDENT else None
        if not manager and not (not manage and member and member.status == "active"):
            raise NotFoundError("Class not found")
        if write and course.status != "active":
            raise ConflictError("Archived classes are read-only. An administrator must reactivate the class first.")
        return course

    @staticmethod
    def is_manager(user, course):
        return user.is_active and (user.role == UserRole.ADMIN or (
            user.role == UserRole.LECTURER and any(
                row.user_id == user.id and row.is_active for row in course.instructors)))

    def read(self, user, course, *, counts=None, enrollment_status=None):
        manager = self.is_manager(user, course)
        metrics = counts or {}
        if not manager:
            metrics = {"resource_count": metrics.get("resource_count", 0)}
        return CourseRead(
            id=course.id, code=course.code, section=course.section, title=course.title,
            description=course.description if enrollment_status != "pending" else None,
            status=course.status, enrollment_mode=course.enrollment_mode,
            term=TermRead.model_validate(course.term), subject=SubjectSummary.model_validate(course.subject),
            instructors=[InstructorRead(id=row.user_id, full_name=row.user.full_name, is_active=row.user.is_active)
                         for row in course.instructors if row.is_active and row.user.role == UserRole.LECTURER
                         and (row.user.is_active or user.role == UserRole.ADMIN)],
            can_manage=manager, join_code=course.join_code if manager else None,
            enrollment_status=enrollment_status, created_at=course.created_at,
            updated_at=course.updated_at, **metrics,
        )

    def list(self, user, query):
        rows, total = self.courses.list_courses(user, query)
        ids = [row.id for row in rows]
        counts = self.courses.counts(ids)
        states = self.courses.enrollment_states(user.id, ids)
        return Page[CourseRead].create([
            self.read(user, row, counts=counts.get(row.id) if states.get(row.id) != "pending" else {},
                      enrollment_status=states.get(row.id)) for row in rows
        ], query, total)

    def detail(self, user, course_id):
        course = self.require(user, course_id)
        counts = self.courses.counts([course_id])
        states = self.courses.enrollment_states(user.id, [course_id])
        return self.read(user, course, counts=counts[course_id], enrollment_status=states.get(course_id))

    def create(self, user, data):
        if user.role not in {UserRole.LECTURER, UserRole.ADMIN} or not user.is_active:
            raise ForbiddenError("Only lecturers and administrators can create classes")
        if not self.courses.term(data.academic_term_id) or not self.courses.subject(data.subject_id):
            raise NotFoundError("Subject or academic term not found")
        # Use the same account lock as admin role changes.
        actor = self.courses.user(user_id=user.id, lock=True)
        if not actor or not actor.is_active or actor.role not in {UserRole.LECTURER, UserRole.ADMIN}:
            raise ForbiddenError("This account can no longer create classes")
        course = Course(**data.model_dump(), created_by=user.id, join_code=secrets.token_hex(6).upper(), status="active")
        if actor.role == UserRole.LECTURER:
            course.instructors = [CourseInstructor(user_id=actor.id, is_active=True)]
        self.courses.commit(course)
        return self.detail(user, course.id)

    def update(self, user, course_id, data):
        course = self.require(user, course_id, manage=True, lock=True)
        values = data.model_dump(exclude_unset=True)
        if user.role != UserRole.ADMIN and set(values) - {"description", "enrollment_mode"}:
            raise ForbiddenError("Only administrators can change structural class fields")
        if course.status == "archived" and not (user.role == UserRole.ADMIN and values == {"status": "active"}):
            raise ConflictError("Reactivate this archived class before editing")
        candidate = {key: getattr(course, key) for key in CourseInput.model_fields}
        candidate.update({key: value for key, value in values.items() if key != "status"})
        validated = CourseInput.model_validate(candidate)
        if not self.courses.term(validated.academic_term_id) or not self.courses.subject(validated.subject_id):
            raise NotFoundError("Subject or academic term not found")
        # Moving an established offering would reinterpret schedules/rosters/resources.
        if any(key in values and values[key] != getattr(course, key) for key in ("subject_id", "academic_term_id")):
            raise ConflictError("Subject and term are fixed after creation; create a new offering instead")
        for key in values:
            setattr(course, key, values[key] if key == "status" else getattr(validated, key))
        self.courses.commit(course)
        return self.detail(user, course_id)

    def rotate_code(self, user, course_id):
        course = self.require(user, course_id, manage=True, write=True)
        course.join_code = secrets.token_hex(6).upper()
        self.courses.commit(course)
        return {"join_code": course.join_code}

    def assign_instructor(self, user, course_id, target_id, *, active=True):
        require_admin(user)
        course = self.require(user, course_id, manage=True, write=True)
        target = self.courses.user(user_id=target_id, lock=True)
        if not target or target.role != UserRole.LECTURER or (active and not target.is_active):
            raise ConflictError("Choose an active Lecturer account")
        assignment = self.courses.instructor(course_id, target_id)
        if assignment is None:
            if not active:
                raise NotFoundError("Instructor assignment not found")
            assignment = CourseInstructor(course_id=course_id, user_id=target_id, is_active=True)
        elif assignment.is_active == active:
            raise ConflictError("Instructor assignment already has that state")
        else:
            assignment.is_active = active
        self.courses.commit(assignment)
        return self.detail(user, course_id)

    def join(self, user, data):
        if user.role != UserRole.STUDENT:
            raise ForbiddenError("Only students can request enrollment")
        course = self.courses.by_code(data.join_code)
        if course is None or course.status != "active" or course.enrollment_mode == "closed":
            raise NotFoundError("This join code is invalid or enrollment is unavailable")
        student = self.courses.user(user_id=user.id, lock=True)
        if not student or not student.is_active or student.role != UserRole.STUDENT:
            raise ForbiddenError("An active Student account is required")
        state = "active" if course.enrollment_mode == "open_with_code" else "pending"
        row = self._enroll(course.id, student, state)
        if state == "pending":
            notify_course(self.courses.db, course.id, "enrollment_pending", instructors=True, actor_id=user.id)
        else:
            notify_user(self.courses.db, user.id, "enrollment_active", course_id=course.id)
        self.courses.commit(row)
        return {"course_id": course.id, "status": state}

    def _enroll(self, course_id, student, state):
        row = self.courses.enrollment(course_id, student.id)
        if row and row.status in {"active", "pending"}:
            raise ConflictError("This student already has an active or pending enrollment")
        if row is None:
            return CourseEnrollment(course_id=course_id, user_id=student.id, status=state)
        row.status = state
        return row

    @staticmethod
    def enrollment_read(row):
        return EnrollmentRead(id=row.id, user_id=row.user_id, full_name=row.user.full_name,
                              email=row.user.email, status=row.status, created_at=row.created_at,
                              updated_at=row.updated_at)

    def add_student(self, user, course_id, data):
        self.require(user, course_id, manage=True, write=True)
        student = self.courses.user(email=data.email, lock=True)
        if not student or not student.is_active or student.role != UserRole.STUDENT:
            raise ConflictError("An active Student account with that email is required")
        row = self._enroll(course_id, student, "active")
        notify_user(self.courses.db, student.id, "enrollment_active", course_id=course_id)
        self.courses.commit(row)
        return self.enrollment_read(row)

    def change_enrollment(self, user, course_id, student_id, data):
        self.require(user, course_id, manage=True, write=True)
        student = self.courses.user(user_id=student_id, lock=True)
        row = self.courses.enrollment(course_id, student_id)
        if not row:
            raise NotFoundError("Enrollment not found")
        if data.status == row.status:
            raise ConflictError("Enrollment already has that state")
        if data.status == "active" and (not student or not student.is_active or student.role != UserRole.STUDENT):
            raise ConflictError("Only active Student accounts can be enrolled")
        row.status = data.status
        notify_user(self.courses.db, student_id, "enrollment_" + data.status, course_id=course_id)
        self.courses.commit(row)
        return self.enrollment_read(row)

    def roster(self, user, course_id, query):
        self.require(user, course_id, manage=True)
        rows, total = self.courses.roster(course_id, query)
        return Page[EnrollmentRead].create([self.enrollment_read(row) for row in rows], query, total)

    def save_term(self, user, data, term_id=None):
        require_admin(user)
        term = self.courses.term(term_id) if term_id else AcademicTerm()
        if term is None:
            raise NotFoundError("Academic term not found")
        if term_id and self.courses.term_referenced(term_id) and (
            term.start_date != data.start_date or term.end_date != data.end_date
        ):
            raise ConflictError("Referenced term dates are fixed to preserve class schedules")
        for key, value in data.model_dump().items():
            setattr(term, key, value)
        self.courses.commit(term)
        return term
