import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma, Transaction } from '../database/database.module';
import { academic_terms, courses } from '../generated/prisma/client';
import { conflict, notFound } from '../common/errors';
import { page, PageQuery, searchPattern } from '../common/validation';
import { courseAccess, resourceAccess } from '../resources/access.policy';
import { CourseQuery, RosterQuery } from './course.schemas';

export function courseManager(user: Actor): Prisma.Sql { return user.role === 'student' ? Prisma.sql`FALSE` : courseAccess(user); }
export function termRead(term: academic_terms) { return { ...term, start_date: term.start_date.toISOString().slice(0,10), end_date: term.end_date.toISOString().slice(0,10) }; }
type CourseRow = courses & { term: Record<string, unknown>; subject: { id: number; name: string; code: string }; instructors: { id: number; full_name: string; is_active: boolean }[];
  can_manage: boolean; enrollment_status: string | null; active_student_count: bigint; resource_count: bigint; pending_enrollment_count: bigint;
  unresolved_question_count: bigint; recent_views: bigint; recent_downloads: bigint };
export function readCourse(row: CourseRow) {
  const pending = row.enrollment_status === 'pending';
  return { id: row.id, code: row.code, section: row.section, title: row.title, description: pending ? null : row.description,
    status: row.status, enrollment_mode: row.enrollment_mode, term: row.term, subject: row.subject, instructors: row.instructors,
    enrollment_status: row.enrollment_status, can_manage: row.can_manage, join_code: row.can_manage ? row.join_code : null,
    active_student_count: row.can_manage && !pending ? Number(row.active_student_count) : 0,
    pending_enrollment_count: row.can_manage && !pending ? Number(row.pending_enrollment_count) : 0,
    resource_count: pending ? 0 : Number(row.resource_count),
    unresolved_question_count: row.can_manage && !pending ? Number(row.unresolved_question_count) : 0,
    recent_views: row.can_manage && !pending ? Number(row.recent_views) : 0,
    recent_downloads: row.can_manage && !pending ? Number(row.recent_downloads) : 0,
    created_at: row.created_at, updated_at: row.updated_at };
}

@Injectable()
export class CourseRepository {
  constructor(private readonly database: Database) {}
  async require(user: Actor, id: number, options: { manage?: boolean; write?: boolean; lock?: boolean } = {}, tx: Transaction = this.database): Promise<courses> {
    // All modifying callers acquire User locks before Course locks.
    if (options.write || options.lock) await tx.$queryRaw`SELECT id FROM courses WHERE id=${id} FOR UPDATE`;
    const rows = await tx.$queryRaw<courses[]>`SELECT c.* FROM courses c WHERE c.id=${id} AND ${options.manage ? courseManager(user) : courseAccess(user)}`;
    if (!rows[0]) throw notFound('Class not found');
    if (options.write && rows[0].status !== 'active') throw conflict('Archived classes are read-only. An administrator must reactivate the class first.');
    return rows[0];
  }
  private async rows(user: Actor, where: Prisma.Sql, limit: number, offset: number, tx: Transaction = this.database): Promise<CourseRow[]> {
    const since = new Date(Date.now() - 7 * 86400000);
    // Current membership and returned metadata share a single SQL snapshot.
    // Counts are database aggregates, never application-loaded rosters.
    return tx.$queryRaw<CourseRow[]>`SELECT c.*,to_jsonb(t) AS term,json_build_object('id',s.id,'name',s.name,'code',s.code) AS subject,
      ${courseManager(user)} AS can_manage,(SELECT ce.status FROM course_enrollments ce WHERE ce.course_id=c.id AND ce.user_id=${user.id}) AS enrollment_status,
      COALESCE((SELECT json_agg(json_build_object('id',u.id,'full_name',u.full_name,'is_active',u.is_active) ORDER BY ci.id) FROM course_instructors ci JOIN users u ON u.id=ci.user_id
        WHERE ci.course_id=c.id AND ci.is_active AND u.role='lecturer' AND (u.is_active OR ${user.role === 'admin'})), '[]'::json) AS instructors,
      (SELECT count(DISTINCT ce.user_id) FROM course_enrollments ce JOIN users u ON u.id=ce.user_id WHERE ce.course_id=c.id AND ce.status='active' AND u.is_active AND u.role='student') AS active_student_count,
      (SELECT count(DISTINCT ce.user_id) FROM course_enrollments ce JOIN users u ON u.id=ce.user_id WHERE ce.course_id=c.id AND ce.status='pending' AND u.is_active AND u.role='student') AS pending_enrollment_count,
      (SELECT count(*) FROM resource_courses rc JOIN resources r ON r.id=rc.resource_id WHERE rc.course_id=c.id AND r.status='approved') AS resource_count,
      (SELECT count(*) FROM resource_questions q JOIN resources r ON r.id=q.resource_id JOIN resource_courses rc ON rc.resource_id=r.id AND rc.course_id=q.course_id
        WHERE q.course_id=c.id AND q.status='open' AND NOT q.is_hidden AND r.status='approved' AND r.visibility='course') AS unresolved_question_count,
      (SELECT count(*) FROM resource_view_history h JOIN resource_courses rc ON rc.resource_id=h.resource_id JOIN resources r ON r.id=rc.resource_id
        JOIN course_enrollments ce ON ce.course_id=rc.course_id AND ce.user_id=h.user_id JOIN users u ON u.id=h.user_id
        WHERE rc.course_id=c.id AND ce.status='active' AND u.role='student' AND u.is_active AND r.status='approved' AND r.visibility='course' AND h.viewed_at >= ${since}) AS recent_views,
      (SELECT count(*) FROM download_history h JOIN resource_courses rc ON rc.resource_id=h.resource_id JOIN resources r ON r.id=rc.resource_id
        JOIN course_enrollments ce ON ce.course_id=rc.course_id AND ce.user_id=h.user_id JOIN users u ON u.id=h.user_id
        WHERE rc.course_id=c.id AND ce.status='active' AND u.role='student' AND u.is_active AND r.status='approved' AND r.visibility='course' AND h.downloaded_at >= ${since}) AS recent_downloads
      FROM courses c JOIN academic_terms t ON t.id=c.academic_term_id JOIN subjects s ON s.id=c.subject_id
      WHERE ${where} ORDER BY c.created_at DESC,c.id DESC OFFSET ${offset} LIMIT ${limit}`;
  }
  async detail(user: Actor, id: number, tx: Transaction = this.database) {
    const rows = await this.rows(user, Prisma.sql`c.id=${id} AND ${courseAccess(user)}`, 1, 0, tx);
    if (!rows[0]) throw notFound('Class not found');
    return readCourse(rows[0]);
  }
  async list(user: Actor, query: CourseQuery) {
    const allowed = user.role === 'student' && !query.manage ? Prisma.sql`(${courseAccess(user)} OR EXISTS(SELECT 1 FROM course_enrollments ce WHERE ce.course_id=c.id AND ce.user_id=${user.id} AND ce.status='pending'))` : courseAccess(user);
    const filters = [query.manage && user.role === 'student' ? Prisma.sql`FALSE` : allowed];
    if (query.academic_term_id) filters.push(Prisma.sql`c.academic_term_id=${query.academic_term_id}`);
    if (query.subject_id) filters.push(Prisma.sql`c.subject_id=${query.subject_id}`);
    if (query.status) filters.push(Prisma.sql`c.status=${query.status}`);
    if (query.instructor_id) filters.push(Prisma.sql`EXISTS(SELECT 1 FROM course_instructors ci WHERE ci.course_id=c.id AND ci.user_id=${query.instructor_id} AND ci.is_active)`);
    if (query.resource_id) filters.push(Prisma.sql`EXISTS(SELECT 1 FROM resource_courses rc JOIN resources r ON r.id=rc.resource_id WHERE rc.course_id=c.id AND r.id=${query.resource_id} AND ${resourceAccess(user)})`);
    if (query.search) filters.push(Prisma.sql`(c.title ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR c.code ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR c.section ILIKE ${searchPattern(query.search)} ESCAPE '\\')`);
    const where = Prisma.join(filters, ' AND ');
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM courses c WHERE ${where}`;
    const rows = await this.rows(user, where, query.size, (query.page-1)*query.size);
    return page(rows.map(readCourse), query, Number(totals[0]?.count ?? 0));
  }
  async terms(query: PageQuery) {
    const where = query.search ? Prisma.sql`name ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR code ILIKE ${searchPattern(query.search)} ESCAPE '\\'` : Prisma.sql`TRUE`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM academic_terms WHERE ${where}`;
    const rows = await this.database.$queryRaw<academic_terms[]>`SELECT * FROM academic_terms WHERE ${where} ORDER BY start_date DESC,id DESC OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows.map(termRead), query, Number(totals[0]?.count ?? 0));
  }
  async roster(user: Actor, id: number, query: RosterQuery) {
    await this.require(user, id, { manage: true });
    const where = Prisma.sql`ce.course_id=${id} AND ${courseManager(user)} ${query.status ? Prisma.sql`AND ce.status=${query.status}` : Prisma.empty}
      ${query.search ? Prisma.sql`AND (u.full_name ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR u.email ILIKE ${searchPattern(query.search)} ESCAPE '\\')` : Prisma.empty}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM course_enrollments ce JOIN courses c ON c.id=ce.course_id JOIN users u ON u.id=ce.user_id WHERE ${where}`;
    const rows = await this.database.$queryRaw<{ id: number; user_id: number; full_name: string; email: string; status: string; created_at: Date; updated_at: Date }[]>`SELECT ce.id,ce.user_id,u.full_name,u.email,ce.status,ce.created_at,ce.updated_at
      FROM course_enrollments ce JOIN courses c ON c.id=ce.course_id JOIN users u ON u.id=ce.user_id WHERE ${where}
      ORDER BY lower(u.full_name),ce.id OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows, query, Number(totals[0]?.count ?? 0));
  }
}
