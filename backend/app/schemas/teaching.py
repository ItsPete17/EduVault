from datetime import date, datetime, time
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator
from app.schemas.course import PageQuery, WriteModel


class ScheduleInput(WriteModel):
    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    location: str = Field(min_length=1, max_length=180)
    effective_start_date: date
    effective_end_date: date

    @model_validator(mode="after")
    def ranges(self):
        if self.start_time.tzinfo or self.end_time.tzinfo:
            raise ValueError("Use institutional local wall times without UTC offsets")
        if self.start_time >= self.end_time or self.effective_start_date > self.effective_end_date:
            raise ValueError("Schedule must have valid time and date ranges")
        return self


class ScheduleRead(ScheduleInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
    course_id: int
    is_active: bool


class OverrideInput(WriteModel):
    date: date
    status: Literal["cancelled", "changed"]
    replacement_start_time: time | None = None
    replacement_end_time: time | None = None
    replacement_location: str | None = Field(default=None, min_length=1, max_length=180)
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def replacement(self):
        start, end = self.replacement_start_time, self.replacement_end_time
        if (start is None) != (end is None) or (start and end and (start.tzinfo or end.tzinfo or start >= end)):
            raise ValueError("Provide a valid pair of local replacement times")
        if self.status == "changed" and not (start or self.replacement_location):
            raise ValueError("A changed session needs a replacement time or location")
        return self


class SessionRead(BaseModel):
    schedule_id: int
    course_id: int
    course_title: str
    date: date
    starts_at: datetime
    ends_at: datetime
    timezone: str
    location: str
    status: Literal["scheduled", "changed", "cancelled"]
    note: str | None


class AnnouncementInput(WriteModel):
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=3, max_length=10000)
    is_pinned: StrictBool = False


class PostAuthor(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    role: str


class AnnouncementRead(AnnouncementInput):
    id: int
    course_id: int
    author: PostAuthor
    created_at: datetime
    updated_at: datetime


class QuestionInput(WriteModel):
    course_id: int | None = Field(default=None, gt=0)
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=3, max_length=5000)


class QuestionEdit(WriteModel):
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=3, max_length=5000)


class ReplyInput(WriteModel):
    body: str = Field(min_length=1, max_length=5000)


class QuestionModeration(WriteModel):
    status: Literal["open", "resolved"] | None = None
    is_pinned: StrictBool | None = None
    is_hidden: StrictBool | None = None

    @model_validator(mode="after")
    def change(self):
        if not self.model_fields_set or any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError("Provide a non-null moderation change")
        return self


class QuestionQuery(PageQuery):
    course_id: int | None = Field(default=None, gt=0)
    status: Literal["open", "resolved"] | None = None
    unanswered: bool = False


class QuestionRead(BaseModel):
    id: int
    resource_id: int
    course_id: int | None
    title: str
    body: str
    status: str
    is_pinned: bool
    is_hidden: bool
    author: PostAuthor
    reply_count: int
    can_moderate: bool
    can_edit: bool
    created_at: datetime
    updated_at: datetime


class ReplyRead(BaseModel):
    id: int
    question_id: int
    body: str
    is_hidden: bool
    author: PostAuthor
    can_edit: bool
    created_at: datetime
    updated_at: datetime


class NotificationRead(BaseModel):
    id: int
    type: str
    title: str
    message: str
    target_url: str | None
    available: bool
    read_at: datetime | None
    created_at: datetime
