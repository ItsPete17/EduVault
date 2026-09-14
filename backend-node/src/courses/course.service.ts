import { Injectable } from '@nestjs/common';
import { normalizeEmail } from '../common/text';
import { randomBytes } from 'node:crypto';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma, Transaction } from '../database/database.module';
import { academic_terms } from '../generated/prisma/client';
import { conflict, forbidden, notFound } from '../common/errors';
import { notices, notifyUser } from '../notifications/notices';
import { CourseRepository, termRead } from './course.repository';
import { CourseInput, CourseUpdate, TermInput } from './course.schemas';

export async function lockedActor(tx: Transaction, user: Actor, targetId?: number): Promise<{ current: Actor; target?: Actor }> {
  const ids = [...new Set([user.id, ...(targetId === undefined ? [] : [targetId])])].sort((a,b) => a-b);
  const rows = await tx.$queryRaw<Actor[]>`SELECT * FROM users WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  const current = rows.find(row => row.id === user.id);
  if (!current?.is_active) throw forbidden('An active account is required');
  return { current, target: rows.find(row => row.id === targetId) };
}
export function requireAdmin(user: Actor): void {
  if (!user.is_active || user.role !== 'admin') throw forbidden('Only an active administrator can perform this action');
}
const enrollmentInclude = { users: { select: { full_name: true, email: true } } } satisfies Prisma.course_enrollmentsInclude;
type Enrollment = Prisma.course_enrollmentsGetPayload<{ include: typeof enrollmentInclude }>;
const enrollmentRead = (row: Enrollment) => ({ id: row.id, user_id: row.user_id, ...row.users, status: row.status, created_at: row.created_at, updated_at: row.updated_at });
const joinCode = () => randomBytes(6).toString('hex').toUpperCase();

@Injectable()
export class CourseService {
  constructor(private readonly database: Database, private readonly courses: CourseRepository) {}
  private async transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    try { return await this.database.$transaction(run); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003'].includes(error.code)) throw conflict('This change conflicts with an existing or referenced record');
      throw error;
    }
  }
  private async catalog(tx: Transaction, termId: number, subjectId: number): Promise<void> {
    // Term date edits take FOR UPDATE; creation cannot race a date edit into an
    // already-referenced term whose schedules would then be reinterpreted.
    const terms = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM academic_terms WHERE id=${termId} FOR SHARE`;
    if (!terms.length || !await tx.subjects.findUnique({ where: { id: subjectId } })) throw notFound('Subject or academic term not found');
  }
  async saveTerm(user: Actor, data: TermInput, id?: number) {
    return this.transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      requireAdmin(current);
      const values = { ...data, start_date: new Date(data.start_date + 'T00:00:00Z'), end_date: new Date(data.end_date + 'T00:00:00Z') };
      if (id !== undefined) {
        const rows = await tx.$queryRaw<academic_terms[]>`SELECT * FROM academic_terms WHERE id=${id} FOR UPDATE`;
        const previous = rows[0];
        if (!previous) throw notFound('Academic term not found');
        if ((previous.start_date.toISOString().slice(0,10) !== data.start_date || previous.end_date.toISOString().slice(0,10) !== data.end_date)
          && await tx.courses.count({ where: { academic_term_id: id } })) throw conflict('Referenced term dates are fixed to preserve class schedules');
        return termRead(await tx.academic_terms.update({ where: { id }, data: { ...values, updated_at: new Date() } }));
      }
      return termRead(await tx.academic_terms.create({ data: values }));
    });
  }
  async create(user: Actor, data: CourseInput) {
    return this.transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      if (!['admin','lecturer'].includes(current.role)) throw forbidden('Only lecturers and administrators can create classes');
      await this.catalog(tx, data.academic_term_id, data.subject_id);
      const course = await tx.courses.create({ data: { ...data, created_by: current.id, join_code: joinCode(), status: 'active' } });
      if (current.role === 'lecturer') await tx.course_instructors.create({ data: { course_id: course.id, user_id: current.id } });
      return this.courses.detail(current, course.id, tx);
    });
  }
  async update(user: Actor, id: number, data: CourseUpdate) {
    return this.transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      const course = await this.courses.require(current, id, { manage: true, lock: true }, tx);
      if (current.role !== 'admin' && Object.keys(data).some(key => !['description','enrollment_mode'].includes(key))) throw forbidden('Only administrators can change structural class fields');
      if (course.status === 'archived' && !(current.role === 'admin' && Object.keys(data).length === 1 && data.status === 'active')) throw conflict('Reactivate this archived class before editing');
      await this.catalog(tx, data.academic_term_id ?? course.academic_term_id, data.subject_id ?? course.subject_id);
      if ((data.subject_id !== undefined && data.subject_id !== course.subject_id) || (data.academic_term_id !== undefined && data.academic_term_id !== course.academic_term_id)) throw conflict('Subject and term are fixed after creation; create a new offering instead');
      await tx.courses.update({ where: { id }, data: { ...data, updated_at: new Date() } });
      return this.courses.detail(current, id, tx);
    });
  }
  async rotateCode(user: Actor, id: number) {
    return this.transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      await this.courses.require(current, id, { manage: true, write: true }, tx);
      const code = joinCode();
      await tx.courses.update({ where: { id }, data: { join_code: code, updated_at: new Date() } });
      return { join_code: code };
    });
  }
  async assign(user: Actor, id: number, targetId: number, active = true) {
    return this.transaction(async tx => {
      const { current, target } = await lockedActor(tx, user, targetId);
      requireAdmin(current);
      await this.courses.require(current, id, { manage: true, write: true }, tx);
      if (!target || target.role !== 'lecturer' || (active && !target.is_active)) throw conflict('Choose an active Lecturer account');
      const where = { course_id_user_id: { course_id: id, user_id: targetId } };
      const old = await tx.course_instructors.findUnique({ where });
      if (!old && !active) throw notFound('Instructor assignment not found');
      if (old?.is_active === active) throw conflict('Instructor assignment already has that state');
      if (old) await tx.course_instructors.update({ where, data: { is_active: active, updated_at: new Date() } });
      else await tx.course_instructors.create({ data: { course_id: id, user_id: targetId, is_active: true } });
      return this.courses.detail(current, id, tx);
    });
  }
  private async enroll(tx: Transaction, id: number, userId: number, status: 'active' | 'pending') {
    const where = { course_id_user_id: { course_id: id, user_id: userId } };
    const previous = await tx.course_enrollments.findUnique({ where });
    if (previous && ['active','pending'].includes(previous.status)) throw conflict('This student already has an active or pending enrollment');
    return previous ? tx.course_enrollments.update({ where, data: { status, updated_at: new Date() }, include: enrollmentInclude })
      : tx.course_enrollments.create({ data: { course_id: id, user_id: userId, status }, include: enrollmentInclude });
  }
  async join(user: Actor, code: string) {
    return this.transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      if (current.role !== 'student') throw forbidden('Only students can request enrollment');
      const rows = await tx.$queryRaw<{ id: number; status: string; enrollment_mode: string }[]>`SELECT id,status,enrollment_mode FROM courses WHERE join_code=${code} FOR UPDATE`;
      const course = rows[0];
      if (!course || course.status !== 'active' || course.enrollment_mode === 'closed') throw notFound('This join code is invalid or enrollment is unavailable');
      const status = course.enrollment_mode === 'open_with_code' ? 'active' : 'pending';
      await this.enroll(tx, course.id, current.id, status);
      if (status === 'active') await notifyUser(tx, current.id, 'enrollment_active', { courseId: course.id });
      else {
        const [title, message] = notices.enrollment_pending;
        await tx.$executeRaw`INSERT INTO notifications(user_id,type,title,message,course_id)
          SELECT DISTINCT u.id,'enrollment_pending',${title}::text,${message}::text,${course.id}::integer
          FROM course_instructors ci JOIN users u ON u.id=ci.user_id WHERE ci.course_id=${course.id} AND ci.is_active AND u.is_active AND u.role='lecturer' AND u.id<>${current.id}`;
      }
      return { course_id: course.id, status };
    });
  }
  async addStudent(user: Actor, id: number, email: string) {
    // Resolve only the target identifier before locking all affected User rows.
    // Its active role/email is checked again after acquiring that lock.
    const target = await this.database.users.findUnique({ where: { email: normalizeEmail(email) }, select: { id: true } });
    return this.transaction(async tx => {
      const { current, target: student } = await lockedActor(tx, user, target?.id);
      await this.courses.require(current, id, { manage: true, write: true }, tx);
      if (!student?.is_active || student.role !== 'student' || student.email !== normalizeEmail(email)) throw conflict('An active Student account with that email is required');
      const row = await this.enroll(tx, id, student.id, 'active');
      await notifyUser(tx, student.id, 'enrollment_active', { courseId: id });
      return enrollmentRead(row);
    });
  }
  async changeEnrollment(user: Actor, id: number, targetId: number, status: 'active' | 'removed') {
    return this.transaction(async tx => {
      const { current, target } = await lockedActor(tx, user, targetId);
      await this.courses.require(current, id, { manage: true, write: true }, tx);
      const where = { course_id_user_id: { course_id: id, user_id: targetId } };
      const row = await tx.course_enrollments.findUnique({ where });
      if (!row) throw notFound('Enrollment not found');
      if (row.status === status) throw conflict('Enrollment already has that state');
      if (status === 'active' && (!target?.is_active || target.role !== 'student')) throw conflict('Only active Student accounts can be enrolled');
      const result = await tx.course_enrollments.update({ where, data: { status, updated_at: new Date() }, include: enrollmentInclude });
      await notifyUser(tx, targetId, status === 'active' ? 'enrollment_active' : 'enrollment_removed', { courseId: id });
      return enrollmentRead(result);
    });
  }
}
