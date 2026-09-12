from typing import TYPE_CHECKING
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import UserRole
from app.db.base_class import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.download_history import DownloadHistory
    from app.models.resource import Resource
    from app.models.resource_view_history import ResourceViewHistory
    from app.models.resource_review import ResourceReview
    from app.models.saved_resource import SavedResource


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    hashed_password: Mapped[str | None] = mapped_column(String(255))
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role", values_callable=lambda enum: [item.value for item in enum]),
        default=UserRole.STUDENT,
        server_default=UserRole.STUDENT.value,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true"), nullable=False
    )

    uploaded_resources: Mapped[list["Resource"]] = relationship(
        back_populates="uploader", foreign_keys="Resource.uploader_id"
    )
    approved_resources: Mapped[list["Resource"]] = relationship(
        back_populates="approver", foreign_keys="Resource.approved_by"
    )
    resource_reviews: Mapped[list["ResourceReview"]] = relationship(
        back_populates="reviewer"
    )
    download_history: Mapped[list["DownloadHistory"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    saved_resources: Mapped[list["SavedResource"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    view_history: Mapped[list["ResourceViewHistory"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
