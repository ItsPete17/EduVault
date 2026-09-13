from datetime import datetime
from enum import StrEnum
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class Intent(StrEnum):
    TODAY_CLASSES = "today_classes"
    TOMORROW_CLASSES = "tomorrow_classes"
    NEXT_CLASS = "next_class"
    RECENT_RESOURCES = "recent_resources"
    UNVIEWED_RESOURCES = "unviewed_resources"
    UNDOWNLOADED_RESOURCES = "undownloaded_resources"
    SAVED_RESOURCES = "saved_resources"
    LATEST_ANNOUNCEMENTS = "latest_announcements"
    RECENT_QUESTION_REPLIES = "recent_question_replies"
    STUDY_RECOMMENDATIONS = "study_recommendations"
    COURSE_ENGAGEMENT = "course_engagement"
    LOW_VIEW_RESOURCES = "low_view_resources"
    LOW_DOWNLOAD_RESOURCES = "low_download_resources"
    UNANSWERED_QUESTIONS = "unanswered_questions"
    GROUNDED = "grounded"
    QUESTION_SUMMARY = "question_summary"


class AssistantQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=1, max_length=2000)
    intent: Intent | None = None
    course_id: int | None = Field(default=None, gt=0)
    resource_id: int | None = Field(default=None, gt=0)


class AssistantSource(BaseModel):
    resource_id: int | None = None
    file_id: int | None = None
    course_id: int | None = None
    title: str
    filename: str | None = None
    locator: str | None = None
    url: str
    excerpt: str | None = None


class AssistantFact(BaseModel):
    title: str
    detail: str
    url: str | None = None
    reason_code: str | None = None


class AssistantResponse(BaseModel):
    response_type: Literal["structured", "generated", "search_results", "unavailable"]
    answer: str
    sources: list[AssistantSource] = Field(default_factory=list)
    facts: list[AssistantFact] = Field(default_factory=list)
    follow_ups: list[str] = Field(default_factory=list)
    provider_used: bool = False


class KnowledgeStatus(BaseModel):
    status: Literal["pending", "ready", "failed", "not_supported"]
    extracted_at: datetime | None = None
    character_count: int = 0
    chunk_count: int = 0
    error_summary: str | None = None
    model_config = ConfigDict(from_attributes=True)
