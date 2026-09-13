"""Private learning progress and derived, disposable knowledge indexes."""
from datetime import datetime
from sqlalchemy import CheckConstraint, Computed, DateTime, Float, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import TSVECTOR, JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base_class import Base, TimestampMixin


class MediaProgress(TimestampMixin, Base):
    __tablename__ = "media_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "resource_file_id", name="uq_media_progress_user_file"),
        CheckConstraint("last_position_seconds >= 0 AND max_position_seconds >= last_position_seconds AND max_position_seconds <= 86400", name="media_positions"),
        CheckConstraint("duration_seconds IS NULL OR (duration_seconds > 0 AND duration_seconds <= 86400)", name="media_duration"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    resource_file_id: Mapped[int] = mapped_column(ForeignKey("resource_files.id", ondelete="CASCADE"), index=True)
    first_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_position_seconds: Mapped[float] = mapped_column(Float)
    max_position_seconds: Mapped[float] = mapped_column(Float)
    duration_seconds: Mapped[float | None] = mapped_column(Float)
    last_watched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AssistantExchange(Base):
    """Bounded recent answers, not shared conversations or provider memory."""
    __tablename__ = "assistant_exchanges"
    __table_args__ = (Index("ix_assistant_exchanges_user_created", "user_id", "created_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    question: Mapped[str] = mapped_column(String(2000))
    response: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ResourceKnowledgeDocument(Base):
    __tablename__ = "resource_knowledge_documents"
    __table_args__ = (CheckConstraint("status IN ('pending','ready','failed','not_supported')", name="knowledge_status"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    resource_file_id: Mapped[int] = mapped_column(ForeignKey("resource_files.id", ondelete="CASCADE"), unique=True)
    status: Mapped[str] = mapped_column(String(20))
    extracted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    extractor_version: Mapped[str] = mapped_column(String(30))
    error_summary: Mapped[str | None] = mapped_column(String(180))
    content_hash: Mapped[str | None] = mapped_column(String(64))
    character_count: Mapped[int] = mapped_column(default=0, server_default="0")
    chunk_count: Mapped[int] = mapped_column(default=0, server_default="0")


class ResourceKnowledgeChunk(Base):
    __tablename__ = "resource_knowledge_chunks"
    __table_args__ = (
        UniqueConstraint("knowledge_document_id", "chunk_index", name="uq_knowledge_chunk_order"),
        Index("ix_knowledge_chunks_search", "search_vector", postgresql_using="gin"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    knowledge_document_id: Mapped[int] = mapped_column(ForeignKey("resource_knowledge_documents.id", ondelete="CASCADE"))
    chunk_index: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
    source_locator: Mapped[str] = mapped_column(String(100))
    search_vector: Mapped[str] = mapped_column(TSVECTOR, Computed("to_tsvector('simple'::regconfig, text)", persisted=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
