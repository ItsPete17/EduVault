from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import ReviewDecision
from app.db.base_class import Base

if TYPE_CHECKING:
    from app.models.resource import Resource
    from app.models.user import User


class ResourceReview(Base):
    __tablename__ = "resource_reviews"
    __table_args__ = (
        Index("ix_resource_reviews_resource_created_at", "resource_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("resources.id", ondelete="CASCADE"), index=True
    )
    reviewer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    decision: Mapped[ReviewDecision] = mapped_column(
        Enum(
            ReviewDecision,
            name="review_decision",
            values_callable=lambda enum: [item.value for item in enum],
        )
    )
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    resource: Mapped["Resource"] = relationship(back_populates="reviews")
    reviewer: Mapped["User"] = relationship(back_populates="resource_reviews")
