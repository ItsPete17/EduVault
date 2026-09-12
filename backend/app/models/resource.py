from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import ResourceStatus
from app.db.base_class import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.category import Category
    from app.models.download_history import DownloadHistory
    from app.models.resource_file import ResourceFile
    from app.models.resource_view_history import ResourceViewHistory
    from app.models.resource_review import ResourceReview
    from app.models.saved_resource import SavedResource
    from app.models.subject import Subject
    from app.models.user import User
    from app.models.course import Course


class Resource(TimestampMixin, Base):
    __tablename__ = "resources"
    __table_args__ = (
        CheckConstraint("visibility IN ('public', 'course')", name="resource_visibility"),
        Index("ix_resources_status_created_at", "status", "created_at"),
        Index("ix_resources_status_updated_at", "status", "updated_at"),
        Index("ix_resources_uploader_created_at", "uploader_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(220), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(String(20), default="public", server_default="public", index=True)
    courses: Mapped[list["Course"]] = relationship(secondary="resource_courses", back_populates="resources")
    uploader_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    status: Mapped[ResourceStatus] = mapped_column(
        Enum(
            ResourceStatus,
            name="resource_status",
            values_callable=lambda enum: [item.value for item in enum],
        ),
        default=ResourceStatus.PENDING,
        server_default=ResourceStatus.PENDING.value,
        index=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    rejection_reason: Mapped[str | None] = mapped_column(Text)

    uploader: Mapped["User"] = relationship(
        back_populates="uploaded_resources", foreign_keys=[uploader_id]
    )
    approver: Mapped["User | None"] = relationship(
        back_populates="approved_resources", foreign_keys=[approved_by]
    )
    category: Mapped["Category"] = relationship(back_populates="resources")
    subject: Mapped["Subject"] = relationship(back_populates="resources")
    files: Mapped[list["ResourceFile"]] = relationship(
        back_populates="resource", cascade="all, delete-orphan"
    )
    reviews: Mapped[list["ResourceReview"]] = relationship(back_populates="resource")
    downloads: Mapped[list["DownloadHistory"]] = relationship(
        back_populates="resource", cascade="all, delete-orphan"
    )
    saves: Mapped[list["SavedResource"]] = relationship(
        back_populates="resource", cascade="all, delete-orphan"
    )
    views: Mapped[list["ResourceViewHistory"]] = relationship(
        back_populates="resource", cascade="all, delete-orphan"
    )
