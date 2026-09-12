"""Course offerings and durable teaching relationships; Subject remains separate."""
from datetime import date
from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Index, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base_class import Base, TimestampMixin


class AcademicTerm(TimestampMixin, Base):
    __tablename__ = "academic_terms"
    __table_args__ = (CheckConstraint("start_date < end_date", name="term_dates"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    code: Mapped[str] = mapped_column(String(30), unique=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))


class Course(TimestampMixin, Base):
    __tablename__ = "courses"
    __table_args__ = (
        UniqueConstraint("academic_term_id", "code", "section", name="uq_courses_term_code_section"),
        CheckConstraint("status IN ('active', 'archived')", name="course_status"),
        CheckConstraint("enrollment_mode IN ('open_with_code', 'approval_required', 'closed')", name="enrollment_mode"),
        Index("ix_courses_term_status", "academic_term_id", "status"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="RESTRICT"), index=True)
    academic_term_id: Mapped[int] = mapped_column(ForeignKey("academic_terms.id", ondelete="RESTRICT"))
    code: Mapped[str] = mapped_column(String(30))
    section: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str | None] = mapped_column(Text)
    enrollment_mode: Mapped[str] = mapped_column(String(30), default="closed", server_default="closed")
    join_code: Mapped[str] = mapped_column(String(24), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="active", server_default="active")
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    term: Mapped["AcademicTerm"] = relationship()
    subject: Mapped["Subject"] = relationship()
    instructors: Mapped[list["CourseInstructor"]] = relationship(back_populates="course")
    resources: Mapped[list["Resource"]] = relationship(secondary="resource_courses", back_populates="courses")


class CourseInstructor(TimestampMixin, Base):
    __tablename__ = "course_instructors"
    __table_args__ = (
        UniqueConstraint("course_id", "user_id", name="uq_course_instructor"),
        Index("ix_course_instructors_user_active", "user_id", "is_active"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    user: Mapped["User"] = relationship()
    course: Mapped["Course"] = relationship(back_populates="instructors")


class CourseEnrollment(TimestampMixin, Base):
    __tablename__ = "course_enrollments"
    __table_args__ = (
        UniqueConstraint("course_id", "user_id", name="uq_course_enrollment"),
        CheckConstraint("status IN ('pending', 'active', 'removed')", name="enrollment_status"),
        Index("ix_course_enrollments_user_status", "user_id", "status"),
        Index("ix_course_enrollments_course_status", "course_id", "status"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending")
    user: Mapped["User"] = relationship()


class ResourceCourse(Base):
    __tablename__ = "resource_courses"
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"), primary_key=True, index=True)
