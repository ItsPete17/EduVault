import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { notFound } from '../common/errors';
import { page, pageQuery, PageQuery, searchPattern } from '../common/validation';
import { courseAccess } from '../resources/access.policy';
import { CourseRepository, courseManager } from '../courses/course.repository';
import { monthStart, numbers } from './analytics.service';

export const studentEngagementQuery = pageQuery.extend({ status: z.enum(['viewed','not_viewed','downloaded','not_downloaded']).optional() });
export type StudentEngagementQuery = z.infer<typeof studentEngagementQuery>;
function scope(user: Actor, id: number): Prisma.Sql {
  // Authorization is evaluated again in each aggregate/read statement. Only
  // a specific course manager can receive its current active Student cohort.
  return Prisma.sql`WITH allowed AS (SELECT c.id FROM courses c WHERE c.id=${id} AND ${courseManager(user)}),
    cohort AS (SELECT DISTINCT u.id,u.full_name,u.email FROM users u JOIN course_enrollments ce ON ce.user_id=u.id JOIN allowed a ON a.id=ce.course_id WHERE u.is_active AND u.role='student' AND ce.status='active'),
    eligible AS (SELECT r.id,r.title FROM resources r JOIN resource_courses rc ON rc.resource_id=r.id JOIN allowed a ON a.id=rc.course_id WHERE r.status='approved' AND r.visibility='course')`;
}
@Injectable()
export class CourseAnalyticsService {
  constructor(private readonly database: Database, private readonly courses: CourseRepository) {}
  async metrics(user: Actor, id: number) {
    await this.courses.require(user, id, { manage: true });
    const cte = scope(user,id), start = monthStart();
    const rows = await this.database.$queryRaw<Record<string,bigint>[]>`${cte} SELECT
      (SELECT count(*) FROM cohort) AS active_students,(SELECT count(*) FROM eligible) AS resource_count,
      (SELECT count(*) FROM resource_view_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id) AS total_views,
      (SELECT count(DISTINCT h.user_id) FROM resource_view_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id) AS unique_student_viewers,
      (SELECT count(*) FROM resource_view_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id WHERE h.viewed_at>=${start}) AS views_this_month,
      (SELECT count(*) FROM download_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id) AS total_downloads,
      (SELECT count(DISTINCT h.user_id) FROM download_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id) AS unique_student_downloaders,
      (SELECT count(*) FROM download_history h JOIN cohort u ON u.id=h.user_id JOIN eligible r ON r.id=h.resource_id WHERE h.downloaded_at>=${start}) AS downloads_this_month,
      (SELECT count(*) FROM resource_questions q JOIN eligible r ON r.id=q.resource_id WHERE q.course_id=${id} AND q.status='open' AND NOT q.is_hidden) AS unresolved_question_count,
      (SELECT count(*) FROM course_announcements a WHERE a.course_id IN (SELECT id FROM allowed) AND NOT a.is_archived) AS announcement_count,
      (SELECT count(DISTINCT p.user_id) FROM media_progress p JOIN cohort u ON u.id=p.user_id JOIN resource_files f ON f.id=p.resource_file_id JOIN eligible r ON r.id=f.resource_id WHERE f.extension='mp4') AS video_started_students,
      (SELECT count(DISTINCT p.user_id) FROM media_progress p JOIN cohort u ON u.id=p.user_id JOIN resource_files f ON f.id=p.resource_file_id JOIN eligible r ON r.id=f.resource_id WHERE f.extension='mp4' AND p.completed_at IS NOT NULL) AS video_completed_students`;
    const top = async (views: boolean) => {
      const table = views ? Prisma.sql`resource_view_history h` : Prisma.sql`download_history h`;
      const values = await this.database.$queryRaw<{ resource_id: number; title: string; count: bigint }[]>`${cte}
        SELECT r.id AS resource_id,r.title,count(*) FROM eligible r JOIN ${table} ON h.resource_id=r.id JOIN cohort u ON u.id=h.user_id GROUP BY r.id,r.title ORDER BY count(*) DESC,r.id LIMIT 5`;
      return values.map(row => ({ ...row, count: Number(row.count) }));
    };
    return { denominator: 'Current active Student accounts with ACTIVE enrollment in this course',
      activity_scope: 'All recorded activity by those students on currently approved resources associated with this course',
      ...numbers(rows[0]!), top_views: await top(true), top_downloads: await top(false) };
  }
  async resources(user: Actor, id: number, query: PageQuery) {
    await this.courses.require(user, id, { manage: true });
    const cte = scope(user,id), where = query.search ? Prisma.sql`r.title ILIKE ${searchPattern(query.search)} ESCAPE '\\'` : Prisma.sql`TRUE`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`${cte} SELECT count(*) FROM eligible r WHERE ${where}`;
    const rows = await this.database.$queryRaw<{ resource_id: number; title: string; active_students: bigint; total_views: bigint; unique_student_viewers: bigint; total_downloads: bigint; unique_student_downloaders: bigint }[]>`${cte}
      SELECT r.id AS resource_id,r.title,(SELECT count(*) FROM cohort) AS active_students,
      (SELECT count(*) FROM resource_view_history h JOIN cohort u ON u.id=h.user_id WHERE h.resource_id=r.id) AS total_views,
      (SELECT count(DISTINCT h.user_id) FROM resource_view_history h JOIN cohort u ON u.id=h.user_id WHERE h.resource_id=r.id) AS unique_student_viewers,
      (SELECT count(*) FROM download_history h JOIN cohort u ON u.id=h.user_id WHERE h.resource_id=r.id) AS total_downloads,
      (SELECT count(DISTINCT h.user_id) FROM download_history h JOIN cohort u ON u.id=h.user_id WHERE h.resource_id=r.id) AS unique_student_downloaders
      FROM eligible r WHERE ${where} ORDER BY lower(r.title),r.id OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows.map(({ resource_id, title, ...counts }) => ({ resource_id, title, ...numbers(counts),
      not_viewed: Math.max(0,Number(counts.active_students-counts.unique_student_viewers)), not_downloaded: Math.max(0,Number(counts.active_students-counts.unique_student_downloaders)) })), query, Number(totals[0]?.count ?? 0));
  }
  async students(user: Actor, courseId: number, resourceId: number, query: StudentEngagementQuery) {
    await this.courses.require(user, courseId, { manage: true });
    const cte = scope(user,courseId);
    const available = await this.database.$queryRaw<{ id: number }[]>`${cte} SELECT id FROM eligible WHERE id=${resourceId}`;
    if (!available.length) throw notFound('Course resource not found');
    const base = Prisma.sql`${cte}, engagement AS (SELECT u.id AS user_id,u.full_name,u.email,
      (SELECT count(*) FROM resource_view_history h WHERE h.user_id=u.id AND h.resource_id=${resourceId}) AS view_count,
      (SELECT count(*) FROM download_history h WHERE h.user_id=u.id AND h.resource_id=${resourceId}) AS download_count,
      (SELECT max(viewed_at) FROM resource_view_history h WHERE h.user_id=u.id AND h.resource_id=${resourceId}) AS last_viewed_at,
      (SELECT max(downloaded_at) FROM download_history h WHERE h.user_id=u.id AND h.resource_id=${resourceId}) AS last_downloaded_at
      FROM cohort u WHERE EXISTS(SELECT 1 FROM eligible WHERE id=${resourceId}))`;
    const filters = [Prisma.sql`TRUE`];
    if (query.search) filters.push(Prisma.sql`(full_name ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR email ILIKE ${searchPattern(query.search)} ESCAPE '\\')`);
    if (query.status) filters.push({ viewed: Prisma.sql`view_count>0`, not_viewed: Prisma.sql`view_count=0`, downloaded: Prisma.sql`download_count>0`, not_downloaded: Prisma.sql`download_count=0` }[query.status]);
    const where = Prisma.join(filters,' AND ');
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`${base} SELECT count(*) FROM engagement WHERE ${where}`;
    const rows = await this.database.$queryRaw<{ user_id: number; full_name: string; email: string; view_count: bigint; download_count: bigint; last_viewed_at: Date | null; last_downloaded_at: Date | null }[]>`${base}
      SELECT * FROM engagement WHERE ${where} ORDER BY lower(full_name),user_id OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows.map(row => ({ ...row, view_count: Number(row.view_count), download_count: Number(row.download_count) })), query, Number(totals[0]?.count ?? 0));
  }
  async summary(user: Actor) {
    const allowed = Prisma.sql`WITH allowed AS (SELECT c.id FROM courses c WHERE c.status='active' AND ${courseAccess(user)})`;
    const rows = await this.database.$queryRaw<Record<string,bigint>[]>`${allowed} SELECT
      (SELECT count(*) FROM allowed) AS active_courses,
      (SELECT count(DISTINCT u.id) FROM users u JOIN course_enrollments ce ON ce.user_id=u.id JOIN allowed a ON a.id=ce.course_id
        WHERE ce.status='active' AND u.is_active AND u.role='student' ${user.role === 'student' ? Prisma.sql`AND u.id=${user.id}` : Prisma.empty}) AS active_students,
      ${user.role === 'student' ? Prisma.sql`0::bigint` : Prisma.sql`(SELECT count(*) FROM course_enrollments ce JOIN users u ON u.id=ce.user_id JOIN allowed a ON a.id=ce.course_id WHERE ce.status='pending' AND u.is_active AND u.role='student')`} AS pending_enrollments,
      ${user.role === 'student' ? Prisma.sql`0::bigint` : Prisma.sql`(SELECT count(*) FROM resource_questions q JOIN allowed a ON a.id=q.course_id JOIN resources r ON r.id=q.resource_id
        WHERE q.status='open' AND NOT q.is_hidden AND r.status='approved' AND r.visibility='course' AND EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=q.course_id))`} AS unresolved_questions`;
    const result = numbers(rows[0]!);
    if (user.role !== 'admin') return result;
    const terms = await this.database.$queryRaw<{ id: number; name: string; count: bigint }[]>`SELECT t.id,t.name,count(*) FROM academic_terms t JOIN courses c ON c.academic_term_id=t.id GROUP BY t.id ORDER BY t.start_date DESC LIMIT 12`;
    return { ...result, active_terms: await this.database.academic_terms.count({ where: { is_active: true } }), courses_by_term: terms.map(row => ({ ...row, count: Number(row.count) })) };
  }
}
