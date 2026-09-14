import { z } from 'zod';
import { UserRole } from './read-models';
export { TokenResponse } from './read-models';

const timestamp = z.preprocess(value => value instanceof Date ? value.toISOString() : value,z.iso.datetime({ offset: true }));
const count = z.number().int().nonnegative();
export const Message = z.strictObject({ message: z.string() });
export const Identifier = z.strictObject({ id: z.number().int() });
export const Count = z.strictObject({ count });
export const AccountProfile = z.strictObject({
  id: z.number().int(),full_name: z.string(),email: z.string(),role: UserRole,is_active: z.boolean(),
  email_verified_at: timestamp.nullable(),created_at: timestamp,last_login_at: timestamp.nullable(),password_changed_at: timestamp.nullable(),
  has_password: z.boolean(),google_connected: z.boolean(),
});
export const AccountSecurity = AccountProfile.extend({ active_session_count: count });
export const AccountSession = z.strictObject({
  id: z.string(),current: z.boolean(),device_label: z.string(),auth_method: z.string(),created_at: timestamp,last_seen_at: timestamp,expires_at: timestamp,
});
export const GoogleConfig = z.strictObject({ enabled: z.boolean() });
export const GoogleStart = z.strictObject({ authorization_url: z.string() });
export const MediaSession = z.strictObject({ stream_path: z.string(),expires_in: z.number().int().positive() });
export const AssistantCapabilities = z.strictObject({
  generation_enabled: z.boolean(),suggestions: z.strictObject({ intent: z.string(),question: z.string() }).array(),history_mode: z.literal('recent_twenty'),notice: z.string(),
});
export const AssistantHistoryEntry = z.strictObject({
  id: z.number().int(),question: z.string(),created_at: timestamp,
  // Historical snapshots may predate the current answer schema. Keep the stored
  // safe JSON exactly as authored; only authorized link disabling occurs in the
  // history service. Do not fabricate defaults or refresh current private text.
  response: z.record(z.string(),z.unknown()),
});
export const CourseJoin = z.strictObject({ course_id: z.number().int(),status: z.enum(['active','pending']) });
export const JoinCode = z.strictObject({ join_code: z.string() });
export const ScheduleOverride = z.strictObject({ id: z.number().int(),date: z.iso.date(),status: z.enum(['changed','cancelled']) });
export const CourseSummary = z.strictObject({
  active_courses: count,active_students: count,pending_enrollments: count,unresolved_questions: count,
  active_terms: count.optional(),courses_by_term: z.strictObject({ id: z.number().int(),name: z.string(),count }).array().optional(),
});
const rankedResource = z.strictObject({ resource_id: z.number().int(),title: z.string(),count });
export const CourseMetrics = z.strictObject({
  denominator: z.string(),activity_scope: z.string(),active_students: count,resource_count: count,total_views: count,unique_student_viewers: count,
  views_this_month: count,total_downloads: count,unique_student_downloaders: count,downloads_this_month: count,unresolved_question_count: count,
  announcement_count: count,video_started_students: count,video_completed_students: count,top_views: rankedResource.array(),top_downloads: rankedResource.array(),
});
