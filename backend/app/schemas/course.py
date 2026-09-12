from datetime import date, datetime
from math import ceil
from typing import Generic, Literal, TypeVar
from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator
from app.schemas.catalog import SubjectSummary

CourseStatus = Literal["active", "archived"]
EnrollmentMode = Literal["open_with_code", "approval_required", "closed"]
EnrollmentStatus = Literal["pending", "active", "removed"]
Visibility = Literal["public", "course"]
T = TypeVar("T")


class PageQuery(BaseModel):
    search: str | None = Field(default=None, max_length=200)
    page: int = Field(default=1, ge=1)
    size: int = Field(default=20, ge=1, le=100)

    @field_validator("search")
    @classmethod
    def clean_search(cls, value):
        return value.strip() or None if value is not None else None


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    size: int
    total: int
    pages: int

    @classmethod
    def create(cls, items, query, total):
        return cls(items=items, page=query.page, size=query.size, total=total,
                   pages=ceil(total / query.size) if total else 0)


class WriteModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TermInput(WriteModel):
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    start_date: date
    end_date: date
    is_active: StrictBool = True

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value):
        return value.upper()

    @model_validator(mode="after")
    def dates(self):
        if self.start_date >= self.end_date:
            raise ValueError("Term start date must be before end date")
        return self


class TermRead(TermInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
    updated_at: datetime


class CourseInput(WriteModel):
    subject_id: int = Field(gt=0)
    academic_term_id: int = Field(gt=0)
    code: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    section: str = Field(min_length=1, max_length=60, pattern=r"^[A-Za-z0-9_-]+$")
    title: str = Field(min_length=3, max_length=180)
    description: str | None = Field(default=None, max_length=5000)
    enrollment_mode: EnrollmentMode = "closed"

    @field_validator("code", "section")
    @classmethod
    def normalize_identity(cls, value):
        return value.upper()


class CourseUpdate(WriteModel):
    subject_id: int | None = Field(default=None, gt=0)
    academic_term_id: int | None = Field(default=None, gt=0)
    code: str | None = Field(default=None, min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    section: str | None = Field(default=None, min_length=1, max_length=60, pattern=r"^[A-Za-z0-9_-]+$")
    title: str | None = Field(default=None, min_length=3, max_length=180)
    description: str | None = Field(default=None, max_length=5000)
    enrollment_mode: EnrollmentMode | None = None
    status: CourseStatus | None = None

    @model_validator(mode="after")
    def changes(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one change")
        if any(getattr(self, key) is None for key in self.model_fields_set - {"description"}):
            raise ValueError("Only description may be null")
        return self


class CourseQuery(PageQuery):
    academic_term_id: int | None = Field(default=None, gt=0)
    subject_id: int | None = Field(default=None, gt=0)
    instructor_id: int | None = Field(default=None, gt=0)
    resource_id: int | None = Field(default=None, gt=0)
    status: CourseStatus | None = None
    manage: bool = False


class InstructorRead(BaseModel):
    id: int
    full_name: str
    is_active: bool = True


class CourseRead(BaseModel):
    id: int
    code: str
    section: str
    title: str
    description: str | None
    status: CourseStatus
    enrollment_mode: EnrollmentMode
    term: TermRead
    subject: SubjectSummary
    instructors: list[InstructorRead]
    enrollment_status: EnrollmentStatus | None = None
    can_manage: bool
    join_code: str | None = None
    active_student_count: int = 0
    resource_count: int = 0
    pending_enrollment_count: int = 0
    unresolved_question_count: int = 0
    recent_views: int = 0
    recent_downloads: int = 0
    created_at: datetime
    updated_at: datetime


class UserAssignment(WriteModel):
    user_id: int = Field(gt=0)


class StudentAdd(WriteModel):
    email: str = Field(min_length=3, max_length=320)


class JoinCourse(WriteModel):
    join_code: str = Field(min_length=8, max_length=24)

    @field_validator("join_code")
    @classmethod
    def normalize(cls, value):
        return value.replace("-", "").upper()


class EnrollmentUpdate(WriteModel):
    status: Literal["active", "removed"]


class RosterQuery(PageQuery):
    status: EnrollmentStatus | None = None


class EnrollmentRead(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    status: EnrollmentStatus
    created_at: datetime
    updated_at: datetime
