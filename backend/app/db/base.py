from app.db.base_class import Base
from app.models.learning import MediaProgress, ResourceKnowledgeDocument, ResourceKnowledgeChunk, AssistantExchange
from app.models.identity import UserSession, RefreshCredential, AccountToken, ExternalIdentity, OAuthAttempt, LecturerAccessRequest
from app.models.course import AcademicTerm, Course, CourseInstructor, CourseEnrollment, ResourceCourse
from app.models.teaching import CourseSchedule, CourseScheduleOverride, CourseAnnouncement, ResourceQuestion, ResourceQuestionReply, Notification
from app.models.category import Category
from app.models.download_history import DownloadHistory
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.models.resource_view_history import ResourceViewHistory
from app.models.resource_review import ResourceReview
from app.models.saved_resource import SavedResource
from app.models.subject import Subject
from app.models.user import User

__all__ = [
    "Base",
    "Category",
    "DownloadHistory",
    "Resource",
    "ResourceFile",
    "ResourceViewHistory",
    "ResourceReview",
    "SavedResource",
    "Subject",
    "User",
    "UserSession",
    "RefreshCredential",
    "AccountToken",
    "ExternalIdentity",
    "OAuthAttempt",
    "LecturerAccessRequest",
]
