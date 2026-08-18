from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base

if TYPE_CHECKING:
    from app.models.resource import Resource
    from app.models.user import User


class ResourceViewHistory(Base):
    __tablename__ = "resource_view_history"
    __table_args__ = (
        Index("ix_resource_view_history_user_viewed", "user_id", "viewed_at"),
        Index(
            "ix_resource_view_history_user_resource_viewed",
            "user_id",
            "resource_id",
            "viewed_at",
        ),
        Index("ix_resource_view_history_resource_viewed", "resource_id", "viewed_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("resources.id", ondelete="CASCADE"), index=True
    )
    viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="view_history")
    resource: Mapped["Resource"] = relationship(back_populates="views")
