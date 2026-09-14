import { Prisma, Transaction } from '../database/database.module';

export const notices = {
  email_verified: ['Email verified', 'Your account email was verified.'],
  password_reset: ['Password reset', 'Your password was reset and all sessions were signed out.'],
  password_changed: ['Password changed', 'Your password was changed. Other sessions were signed out.'],
  sessions_revoked: ['Sessions signed out', 'One or more account sessions were signed out.'],
  google_connected: ['Google connected', 'A Google sign-in method was connected to your account.'],
  google_disconnected: ['Google disconnected', 'Google sign-in was disconnected from your account.'],
  lecturer_request_new: ['Lecturer request', 'A new Lecturer access request needs administrative review.'],
  lecturer_request_approved: ['Lecturer access approved', 'Your Lecturer access request was approved. Course assignments remain separate.'],
  lecturer_request_rejected: ['Lecturer access reviewed', 'Your Lecturer access request was declined. View your request for the review reason.'],
  enrollment_pending: ['Enrollment request', 'A student requested access to a class you teach.'],
  enrollment_active: ['Class enrollment approved', 'You now have access to the class.'],
  enrollment_removed: ['Class enrollment updated', 'Your request was declined or your enrollment was removed. Contact an instructor if needed.'],
  announcement: ['New class announcement', 'Your instructor published a class announcement.'],
  resource_approved: ['Resource approved', 'A resource is now approved. Open it to view the current details.'],
  resource_rejected: ['Resource needs revision', 'An administrator requested changes to your resource.'],
  question: ['New learning question', 'A student posted a question in your teaching workspace.'],
  reply: ['New question reply', 'An instructor replied to your learning question.'],
  resolved: ['Question resolved', 'An instructor marked your question resolved.'],
} as const;
export type Notice = keyof typeof notices;
export async function notifyUser(tx: Transaction, userId: number, kind: Notice,
  target: { actorId?: number; courseId?: number; resourceId?: number; questionId?: number } = {}): Promise<void> {
  if (target.actorId === userId) return;
  const [title, message] = notices[kind];
  await tx.notifications.create({ data: { user_id: userId, type: kind, title, message,
    course_id: target.courseId, resource_id: target.resourceId, question_id: target.questionId } });
}
export async function notifyCourse(tx: Transaction, courseId: number, kind: Notice,
  target: { instructors?: boolean; actorId?: number; resourceId?: number; questionId?: number } = {}): Promise<void> {
  const [title, message] = notices[kind];
  const membership = target.instructors ? Prisma.sql`course_instructors m` : Prisma.sql`course_enrollments m`;
  const state = target.instructors ? Prisma.sql`m.is_active AND u.role='lecturer'` : Prisma.sql`m.status='active' AND u.role='student'`;
  await tx.$executeRaw`INSERT INTO notifications(user_id,type,title,message,course_id,resource_id,question_id)
    SELECT DISTINCT u.id,${kind}::text,${title}::text,${message}::text,${courseId}::integer,${target.resourceId ?? null}::integer,${target.questionId ?? null}::integer
    FROM ${membership} JOIN users u ON u.id=m.user_id WHERE m.course_id=${courseId} AND ${state} AND u.is_active
    ${target.actorId === undefined ? Prisma.empty : Prisma.sql`AND u.id<>${target.actorId}`}`;
}
