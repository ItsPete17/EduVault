from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base

if TYPE_CHECKING:
    from app.models.resource import Resource
    from app.models.resource_file import ResourceFile
    from app.models.user import User


class DownloadHistory(Base):
    __tablename__ = "download_history"
    __table_args__ = (Index("ix_download_history_user_downloaded", "user_id", "downloaded_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("resources.id", ondelete="CASCADE"), index=True
    )
    resource_file_id: Mapped[int | None] = mapped_column(
        ForeignKey("resource_files.id", ondelete="SET NULL"), index=True
    )
    downloaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    # Unknown for legacy events; never backfill from mutable current metadata.
    resource_title_snapshot: Mapped[str | None] = mapped_column(String(220))
    category_name_snapshot: Mapped[str | None] = mapped_column(String(100))
    subject_name_snapshot: Mapped[str | None] = mapped_column(String(150))
    subject_code_snapshot: Mapped[str | None] = mapped_column(String(30))
    original_filename_snapshot: Mapped[str | None] = mapped_column(String(255))
    extension_snapshot: Mapped[str | None] = mapped_column(String(30))
    file_size_snapshot: Mapped[int | None] = mapped_column(BigInteger)

    user: Mapped["User"] = relationship(back_populates="download_history")
    resource: Mapped["Resource"] = relationship(back_populates="downloads")
    file: Mapped["ResourceFile | None"] = relationship(back_populates="downloads")
