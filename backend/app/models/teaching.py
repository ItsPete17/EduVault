"""Schedules, educational discussion, and self-scoped notification records."""
from datetime import date as DateValue, datetime, time
from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, Time, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base_class import Base, TimestampMixin


class CourseSchedule(TimestampMixin, Base):
    __tablename__ = "course_schedules"
    __table_args__ = (
        CheckConstraint("day_of_week BETWEEN 0 AND 6", name="schedule_weekday"),
        CheckConstraint("start_time < end_time", name="schedule_times"),
        CheckConstraint("effective_start_date <= effective_end_date", name="schedule_dates"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"), index=True)
    day_of_week: Mapped[int]
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    location: Mapped[str] = mapped_column(String(180))
    effective_start_date: Mapped[DateValue] = mapped_column(Date)
    effective_end_date: Mapped[DateValue] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    course: Mapped["Course"] = relationship()
    overrides: Mapped[list["CourseScheduleOverride"]] = relationship(back_populates="schedule")


class CourseScheduleOverride(TimestampMixin, Base):
    __tablename__ = "course_schedule_overrides"
    __table_args__ = (
        UniqueConstraint("schedule_id", "date", name="uq_schedule_override_date"),
        CheckConstraint("status IN ('cancelled', 'changed')", name="override_status"),
        CheckConstraint("(replacement_start_time IS NULL AND replacement_end_time IS NULL) OR (replacement_start_time IS NOT NULL AND replacement_end_time IS NOT NULL AND replacement_start_time < replacement_end_time)", name="override_times"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    schedule_id: Mapped[int] = mapped_column(ForeignKey("course_schedules.id", ondelete="RESTRICT"))
    date: Mapped[DateValue] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20))
    replacement_start_time: Mapped[time | None] = mapped_column(Time)
    replacement_end_time: Mapped[time | None] = mapped_column(Time)
    replacement_location: Mapped[str | None] = mapped_column(String(180))
    note: Mapped[str | None] = mapped_column(String(500))
    schedule: Mapped["CourseSchedule"] = relationship(back_populates="overrides")


class CourseAnnouncement(TimestampMixin, Base):
    __tablename__ = "course_announcements"
    __table_args__ = (Index("ix_announcements_course_pinned_time", "course_id", "is_pinned", "created_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    author: Mapped["User"] = relationship()


class ResourceQuestion(TimestampMixin, Base):
    __tablename__ = "resource_questions"
    __table_args__ = (
        CheckConstraint("status IN ('open', 'resolved')", name="question_status"),
        Index("ix_questions_course_status_time", "course_id", "status", "created_at"),
        Index("ix_questions_resource_course", "resource_id", "course_id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id", ondelete="RESTRICT"))
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="open", server_default="open")
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    author: Mapped["User"] = relationship()
    resource: Mapped["Resource"] = relationship()


class ResourceQuestionReply(TimestampMixin, Base):
    __tablename__ = "resource_question_replies"
    id: Mapped[int] = mapped_column(primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("resource_questions.id", ondelete="RESTRICT"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    body: Mapped[str] = mapped_column(Text)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    author: Mapped["User"] = relationship()


class Notification(TimestampMixin, Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_read_time", "user_id", "read_at", "created_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(180))
    message: Mapped[str] = mapped_column(String(500))
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("resources.id", ondelete="SET NULL"))
    question_id: Mapped[int | None] = mapped_column(ForeignKey("resource_questions.id", ondelete="SET NULL"))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
