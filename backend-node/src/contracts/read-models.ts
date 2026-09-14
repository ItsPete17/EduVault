// Public response DTOs ported once from the audited Phase 12 models.
// These are runtime contracts attached to actual Nest controllers, not a served
// copy of the historical OpenAPI document. Edit and test these with the domain.
import { z } from 'zod';

const timestamp = z.preprocess(value => value instanceof Date ? value.toISOString() : value, z.iso.datetime({ offset: true }));

export const UserRole = z.enum(["student","lecturer","admin"]);

export const AdminUserRead = z.strictObject({
  "full_name": z.string(),
  "email": z.string(),
  "id": z.number().int(),
  "role": UserRole,
  "is_active": z.boolean(),
  "created_at": timestamp,
  "updated_at": timestamp,
  "email_verified_at": timestamp.nullable().optional(),
  "owned_resource_count": z.number().int(),
  "has_password": z.boolean(),
  "google_connected": z.boolean().nullable().optional(),
  "active_session_count": z.number().int().nullable().optional()
});

export const AdminUserPage = z.strictObject({
  "items": AdminUserRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const LecturerRequestRead = z.strictObject({
  "id": z.number().int(),
  "user_id": z.number().int(),
  "full_name": z.string(),
  "email": z.string(),
  "reason": z.string(),
  "department": z.string().nullable(),
  "staff_identifier": z.string().nullable(),
  "status": z.string(),
  "review_reason": z.string().nullable(),
  "reviewed_at": timestamp.nullable(),
  "created_at": timestamp
});

export const Page_LecturerRequestRead_ = z.strictObject({
  "items": LecturerRequestRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const PersonalAnalyticsRead = z.strictObject({
  "saved_resources": z.number().int(),
  "total_downloads": z.number().int(),
  "downloads_this_month": z.number().int(),
  "total_views": z.number().int(),
  "views_this_month": z.number().int()
});

export const ResourceStatusCounts = z.strictObject({
  "pending": z.number().int(),
  "approved": z.number().int(),
  "rejected": z.number().int(),
  "archived": z.number().int(),
  "total": z.number().int()
});

export const ResourceStatus = z.enum(["pending","approved","rejected","archived"]);

export const RankedResourceRead = z.strictObject({
  "id": z.number().int(),
  "title": z.string(),
  "status": ResourceStatus,
  "count": z.number().int()
});

export const LecturerAnalyticsRead = z.strictObject({
  "resources": ResourceStatusCounts,
  "total_downloads": z.number().int(),
  "downloads_this_month": z.number().int(),
  "total_views": z.number().int(),
  "views_this_month": z.number().int(),
  "top_downloaded": RankedResourceRead.array(),
  "top_viewed": RankedResourceRead.array()
});

export const AccountRoleCounts = z.strictObject({
  "student": z.number().int(),
  "lecturer": z.number().int(),
  "admin": z.number().int(),
  "total": z.number().int()
});

export const AdminAnalyticsRead = z.strictObject({
  "resources": ResourceStatusCounts,
  "total_downloads": z.number().int(),
  "downloads_this_month": z.number().int(),
  "total_views": z.number().int(),
  "views_this_month": z.number().int(),
  "top_downloaded": RankedResourceRead.array(),
  "top_viewed": RankedResourceRead.array(),
  "accounts": AccountRoleCounts
});

export const ResourceEngagementRead = z.strictObject({
  "resource_id": z.number().int(),
  "title": z.string(),
  "active_students": z.number().int(),
  "total_views": z.number().int(),
  "unique_student_viewers": z.number().int(),
  "not_viewed": z.number().int(),
  "total_downloads": z.number().int(),
  "unique_student_downloaders": z.number().int(),
  "not_downloaded": z.number().int()
});

export const Page_ResourceEngagementRead_ = z.strictObject({
  "items": ResourceEngagementRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const StudentEngagementRead = z.strictObject({
  "user_id": z.number().int(),
  "full_name": z.string(),
  "email": z.string(),
  "view_count": z.number().int(),
  "download_count": z.number().int(),
  "last_viewed_at": timestamp.nullable(),
  "last_downloaded_at": timestamp.nullable()
});

export const Page_StudentEngagementRead_ = z.strictObject({
  "items": StudentEngagementRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const AssistantSource = z.strictObject({
  "resource_id": z.number().int().nullable().optional(),
  "file_id": z.number().int().nullable().optional(),
  "course_id": z.number().int().nullable().optional(),
  "title": z.string(),
  "filename": z.string().nullable().optional(),
  "locator": z.string().nullable().optional(),
  "url": z.string(),
  "excerpt": z.string().nullable().optional()
});

export const AssistantFact = z.strictObject({
  "title": z.string(),
  "detail": z.string(),
  "url": z.string().nullable().optional(),
  "reason_code": z.string().nullable().optional()
});

export const AssistantResponse = z.strictObject({
  "response_type": z.enum(["structured","generated","search_results","unavailable"]),
  "answer": z.string(),
  "sources": AssistantSource.array().optional(),
  "facts": AssistantFact.array().optional(),
  "follow_ups": z.string().array().optional(),
  "provider_used": z.boolean().default(false)
});

export const UserRead = z.strictObject({
  "full_name": z.string(),
  "email": z.string(),
  "id": z.number().int(),
  "role": UserRole,
  "is_active": z.boolean(),
  "created_at": timestamp,
  "updated_at": timestamp,
  "email_verified_at": timestamp.nullable().optional()
});

export const TokenResponse = z.strictObject({
  "access_token": z.string(),
  "token_type": z.literal("bearer").default("bearer"),
  "expires_in": z.number().int()
});

export const CategoryRead = z.strictObject({
  "id": z.number().int(),
  "name": z.string(),
  "slug": z.string(),
  "description": z.string().nullable(),
  "created_at": timestamp
});

export const SubjectRead = z.strictObject({
  "id": z.number().int(),
  "name": z.string(),
  "code": z.string(),
  "description": z.string().nullable(),
  "created_at": timestamp
});

export const TermRead = z.strictObject({
  "name": z.string().min(2).max(120),
  "code": z.string().min(2).max(30),
  "start_date": z.iso.date(),
  "end_date": z.iso.date(),
  "is_active": z.boolean().default(true),
  "id": z.number().int(),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_TermRead_ = z.strictObject({
  "items": TermRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const SubjectSummary = z.strictObject({
  "id": z.number().int(),
  "name": z.string(),
  "code": z.string()
});

export const InstructorRead = z.strictObject({
  "id": z.number().int(),
  "full_name": z.string(),
  "is_active": z.boolean().default(true)
});

export const CourseRead = z.strictObject({
  "id": z.number().int(),
  "code": z.string(),
  "section": z.string(),
  "title": z.string(),
  "description": z.string().nullable(),
  "status": z.enum(["active","archived"]),
  "enrollment_mode": z.enum(["open_with_code","approval_required","closed"]),
  "term": TermRead,
  "subject": SubjectSummary,
  "instructors": InstructorRead.array(),
  "enrollment_status": z.enum(["pending","active","removed"]).nullable().optional(),
  "can_manage": z.boolean(),
  "join_code": z.string().nullable().optional(),
  "active_student_count": z.number().int().default(0),
  "resource_count": z.number().int().default(0),
  "pending_enrollment_count": z.number().int().default(0),
  "unresolved_question_count": z.number().int().default(0),
  "recent_views": z.number().int().default(0),
  "recent_downloads": z.number().int().default(0),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_CourseRead_ = z.strictObject({
  "items": CourseRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const SessionRead = z.strictObject({
  "schedule_id": z.number().int(),
  "course_id": z.number().int(),
  "course_title": z.string(),
  "date": z.iso.date(),
  "starts_at": timestamp,
  "ends_at": timestamp,
  "timezone": z.string(),
  "location": z.string(),
  "status": z.enum(["scheduled","changed","cancelled"]),
  "note": z.string().nullable()
});

export const PostAuthor = z.strictObject({
  "id": z.number().int(),
  "full_name": z.string(),
  "role": z.string()
});

export const AnnouncementRead = z.strictObject({
  "title": z.string().min(3).max(180),
  "body": z.string().min(3).max(10000),
  "is_pinned": z.boolean().default(false),
  "id": z.number().int(),
  "course_id": z.number().int(),
  "author": PostAuthor,
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_AnnouncementRead_ = z.strictObject({
  "items": AnnouncementRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const QuestionRead = z.strictObject({
  "id": z.number().int(),
  "resource_id": z.number().int(),
  "course_id": z.number().int().nullable(),
  "title": z.string(),
  "body": z.string(),
  "status": z.string(),
  "is_pinned": z.boolean(),
  "is_hidden": z.boolean(),
  "author": PostAuthor,
  "reply_count": z.number().int(),
  "can_moderate": z.boolean(),
  "can_edit": z.boolean(),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_QuestionRead_ = z.strictObject({
  "items": QuestionRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const EnrollmentRead = z.strictObject({
  "id": z.number().int(),
  "user_id": z.number().int(),
  "full_name": z.string(),
  "email": z.string(),
  "status": z.enum(["pending","active","removed"]),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_EnrollmentRead_ = z.strictObject({
  "items": EnrollmentRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const ScheduleRead = z.strictObject({
  "day_of_week": z.number().int().min(0).max(6),
  "start_time": z.string(),
  "end_time": z.string(),
  "location": z.string().min(1).max(180),
  "effective_start_date": z.iso.date(),
  "effective_end_date": z.iso.date(),
  "id": z.number().int(),
  "course_id": z.number().int(),
  "is_active": z.boolean()
});

export const ReplyRead = z.strictObject({
  "id": z.number().int(),
  "question_id": z.number().int(),
  "body": z.string(),
  "is_hidden": z.boolean(),
  "author": PostAuthor,
  "can_edit": z.boolean(),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const Page_ReplyRead_ = z.strictObject({
  "items": ReplyRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const ResourceFileRead = z.strictObject({
  "id": z.number().int(),
  "original_filename": z.string(),
  "mime_type": z.string(),
  "extension": z.string(),
  "file_size": z.number().int(),
  "created_at": timestamp
});

export const HealthResponse = z.strictObject({
  "status": z.string(),
  "service": z.string()
});

export const ReadinessChecks = z.strictObject({
  "database": z.enum(["ok","unavailable"]),
  "storage": z.enum(["ok","unavailable"])
});

export const ReadinessResponse = z.strictObject({
  "status": z.enum(["ready","not_ready"]),
  "service": z.string(),
  "checks": ReadinessChecks
});

export const ViewRecordRead = z.strictObject({
  "recorded": z.boolean(),
  "viewed_at": timestamp
});

export const CategorySummary = z.strictObject({
  "id": z.number().int(),
  "name": z.string(),
  "slug": z.string()
});

export const UploaderSummary = z.strictObject({
  "id": z.number().int(),
  "full_name": z.string()
});
export const EngagementResourceSummary = z.strictObject({
  "id": z.number().int(),
  "title": z.string(),
  "description": z.string().nullable(),
  "status": ResourceStatus,
  "visibility": z.string().default("public"),
  "category": CategorySummary,
  "subject": SubjectSummary,
  "uploader": UploaderSummary,
  "created_at": timestamp,
  "updated_at": timestamp
});

export const ViewHistoryRead = z.strictObject({
  "id": z.number().int(),
  "viewed_at": timestamp,
  "available": z.boolean(),
  "resource": EngagementResourceSummary.nullable()
});

export const ViewHistoryPage = z.strictObject({
  "items": ViewHistoryRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const DownloadSnapshot = z.strictObject({
  "resource_title": z.string(),
  "category_name": z.string().nullable(),
  "subject_name": z.string().nullable(),
  "subject_code": z.string().nullable(),
  "original_filename": z.string().nullable(),
  "extension": z.string().nullable(),
  "file_size": z.number().int().nullable()
});

export const DownloadResourceSummary = z.strictObject({
  "id": z.number().int(),
  "title": z.string(),
  "status": ResourceStatus,
  "category": CategorySummary,
  "subject": SubjectSummary
});

export const DownloadFileSummary = z.strictObject({
  "id": z.number().int(),
  "original_filename": z.string(),
  "extension": z.string(),
  "file_size": z.number().int()
});

export const DownloadHistoryRead = z.strictObject({
  "id": z.number().int(),
  "downloaded_at": timestamp,
  "available": z.boolean(),
  "snapshot": DownloadSnapshot.nullable(),
  "resource": DownloadResourceSummary.nullable(),
  "file": DownloadFileSummary.nullable()
});

export const DownloadHistoryPage = z.strictObject({
  "items": DownloadHistoryRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const SavedResourceRead = z.strictObject({
  "id": z.number().int(),
  "saved_at": timestamp,
  "resource": EngagementResourceSummary
});

export const SavedResourcePage = z.strictObject({
  "items": SavedResourceRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const SavedResourceStatus = z.strictObject({
  "resource_ids": z.number().int().array()
});

export const KnowledgeStatus = z.strictObject({
  "status": z.enum(["pending","ready","failed","not_supported"]),
  "extracted_at": timestamp.nullable().optional(),
  "character_count": z.number().int().default(0),
  "chunk_count": z.number().int().default(0),
  "error_summary": z.string().nullable().optional()
});

export const MediaProgressRead = z.strictObject({
  "last_position_seconds": z.number(),
  "max_position_seconds": z.number(),
  "duration_seconds": z.number().nullable(),
  "first_started_at": timestamp,
  "last_watched_at": timestamp,
  "completed_at": timestamp.nullable()
});

export const NotificationRead = z.strictObject({
  "id": z.number().int(),
  "type": z.string(),
  "title": z.string(),
  "message": z.string(),
  "target_url": z.string().nullable(),
  "available": z.boolean(),
  "read_at": timestamp.nullable(),
  "created_at": timestamp
});

export const Page_NotificationRead_ = z.strictObject({
  "items": NotificationRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const ResourceFilePolicy = z.strictObject({
  "allowed_extensions": z.string().array(),
  "max_upload_size_bytes": z.number().int(),
  "max_upload_size_mb": z.number().int()
});

export const ResourceRead = z.strictObject({
  "id": z.number().int(),
  "title": z.string(),
  "description": z.string().nullable(),
  "status": ResourceStatus,
  "visibility": z.enum(["public","course"]).default("public"),
  "rejection_reason": z.string().nullable(),
  "category": CategorySummary,
  "subject": SubjectSummary,
  "uploader": UploaderSummary,
  "created_at": timestamp,
  "updated_at": timestamp
});

export const ResourcePage = z.strictObject({
  "items": ResourceRead.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const ReviewQueueItem = z.strictObject({
  "id": z.number().int(),
  "title": z.string(),
  "description": z.string().nullable(),
  "status": ResourceStatus,
  "category": CategorySummary,
  "subject": SubjectSummary,
  "uploader": UploaderSummary,
  "attachment_count": z.number().int(),
  "created_at": timestamp,
  "updated_at": timestamp
});

export const ReviewQueuePage = z.strictObject({
  "items": ReviewQueueItem.array(),
  "page": z.number().int(),
  "size": z.number().int(),
  "total": z.number().int(),
  "pages": z.number().int()
});

export const ResourceStatsRead = z.strictObject({
  "pending": z.number().int(),
  "approved": z.number().int(),
  "rejected": z.number().int(),
  "archived": z.number().int(),
  "total": z.number().int()
});

export const ReviewDecision = z.enum(["approved","rejected"]);

export const ReviewerSummary = z.strictObject({
  "id": z.number().int(),
  "full_name": z.string()
});

export const ResourceReviewRead = z.strictObject({
  "id": z.number().int(),
  "decision": ReviewDecision,
  "reason": z.string().nullable(),
  "reviewer": ReviewerSummary,
  "created_at": timestamp
});



