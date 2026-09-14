import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma, Transaction } from '../database/database.module';
import { resource_questions, resources } from '../generated/prisma/client';
import { conflict, forbidden, notFound } from '../common/errors';
import { page, PageQuery, searchPattern } from '../common/validation';
import { CourseRepository } from '../courses/course.repository';
import { lockedActor } from '../courses/course.service';
import { notifyCourse, notifyUser } from '../notifications/notices';
import { ResourceRepository } from '../resources/resource.repository';
import { courseAccess, resourceAccess } from '../resources/access.policy';
import { ModerationInput, QuestionEdit, QuestionInput, QuestionQuery } from './discussion.schemas';

// Static aliases q/r/c are shared by all discussion read queries. A shared
// resource never grants access to another associated course's discussion.
export function discussionAccess(user: Actor): Prisma.Sql {
  return Prisma.sql`${resourceAccess(user)} AND ((r.visibility='public' AND q.course_id IS NULL) OR
    (r.visibility='course' AND q.course_id IS NOT NULL AND EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=q.course_id) AND ${courseAccess(user, Prisma.sql`q.course_id`)}))`;
}
function moderator(user: Actor): Prisma.Sql {
  if (user.role === 'admin') return Prisma.sql`TRUE`;
  if (user.role !== 'lecturer') return Prisma.sql`FALSE`;
  return Prisma.sql`((q.course_id IS NULL AND r.uploader_id=${user.id}) OR (q.course_id IS NOT NULL AND ${courseAccess(user, Prisma.sql`q.course_id`)}))`;
}
type QuestionRow = { id: number; resource_id: number; course_id: number | null; title: string; body: string; status: string; is_pinned: boolean; is_hidden: boolean;
  author: { id: number; full_name: string; role: string }; reply_count: bigint; can_moderate: boolean; can_edit: boolean; created_at: Date; updated_at: Date };
@Injectable()
export class DiscussionService {
  constructor(private readonly database: Database, private readonly courses: CourseRepository, private readonly resources: ResourceRepository) {}
  private async context(user: Actor, resourceId: number, courseId: number | null, tx: Transaction = this.database, write = false) {
    if (write) await this.resources.locked(tx, resourceId);
    const rows = await tx.$queryRaw<resources[]>`SELECT r.* FROM resources r WHERE r.id=${resourceId} AND ${resourceAccess(user)} AND
      ((r.visibility='public' AND ${courseId}::integer IS NULL) OR (r.visibility='course' AND EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=${courseId}::integer)))`;
    const resource = rows[0];
    if (!resource) throw notFound('Resource discussion not found');
    const course = courseId === null ? null : await this.courses.require(user, courseId, { write }, tx);
    if (write && resource.status !== 'approved') throw conflict('Questions and replies require a currently approved resource');
    const canModerate = user.role === 'admin' || (user.role === 'lecturer' && (course !== null || resource.uploader_id === user.id));
    return { resource, moderator: canModerate, course };
  }
  async questions(user: Actor, query: QuestionQuery, resourceId?: number, courseId?: number, attention = false) {
    if (attention && !['admin','lecturer'].includes(user.role)) throw forbidden('Teaching attention is restricted to instructors and administrators');
    const contextCourse = courseId ?? (resourceId !== undefined ? query.course_id : undefined);
    if (resourceId !== undefined) await this.context(user, resourceId, contextCourse ?? null);
    else if (contextCourse !== undefined) await this.courses.require(user, contextCourse);
    const filters = [discussionAccess(user)];
    if (resourceId !== undefined) filters.push(Prisma.sql`r.id=${resourceId}`);
    if (attention) filters.push(Prisma.sql`q.course_id IS NOT NULL AND c.status='active' AND r.status='approved' AND r.visibility='course' AND NOT q.is_hidden`);
    else filters.push(contextCourse === undefined ? Prisma.sql`q.course_id IS NULL` : Prisma.sql`q.course_id=${contextCourse}`);
    if (query.status) filters.push(Prisma.sql`q.status=${query.status}`);
    if (query.search) filters.push(Prisma.sql`NOT q.is_hidden AND q.title ILIKE ${searchPattern(query.search)} ESCAPE '\\'`);
    if (query.unanswered) filters.push(Prisma.sql`NOT EXISTS(SELECT 1 FROM resource_question_replies reply WHERE reply.question_id=q.id AND NOT reply.is_hidden)`);
    const where = Prisma.join(filters, ' AND ');
    const joins = Prisma.sql`FROM resource_questions q JOIN resources r ON r.id=q.resource_id LEFT JOIN courses c ON c.id=q.course_id`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) ${joins} WHERE ${where}`;
    const rows = await this.database.$queryRaw<QuestionRow[]>`SELECT q.id,q.resource_id,q.course_id,
      CASE WHEN q.is_hidden THEN 'Removed question' ELSE q.title END AS title,CASE WHEN q.is_hidden THEN 'This post was removed.' ELSE q.body END AS body,
      q.status,q.is_pinned,q.is_hidden,json_build_object('id',u.id,'full_name',u.full_name,'role',u.role) AS author,
      (SELECT count(*) FROM resource_question_replies reply WHERE reply.question_id=q.id) AS reply_count,
      (${moderator(user)} AND (c.id IS NULL OR c.status<>'archived')) AS can_moderate,
      (q.author_id=${user.id} AND q.status='open' AND NOT q.is_hidden AND (c.id IS NULL OR c.status<>'archived')) AS can_edit,
      q.created_at,q.updated_at ${joins} JOIN users u ON u.id=q.author_id WHERE ${where}
      ORDER BY q.is_pinned DESC,q.created_at DESC,q.id DESC OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows.map(row => ({ ...row, reply_count: Number(row.reply_count) })), query, Number(totals[0]?.count ?? 0));
  }
  async ask(user: Actor, resourceId: number, data: QuestionInput) {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      const context = await this.context(current, resourceId, data.course_id, tx, true);
      const row = await tx.resource_questions.create({ data: { ...data, resource_id: resourceId, author_id: current.id, status: 'open', is_pinned: false, is_hidden: false } });
      if (data.course_id !== null) await notifyCourse(tx, data.course_id, 'question', { instructors: true, actorId: current.id, resourceId, questionId: row.id });
      else await notifyUser(tx, context.resource.uploader_id, 'question', { actorId: current.id, resourceId, questionId: row.id });
      return { id: row.id };
    });
  }
  private async withQuestion<T>(user: Actor, id: number, run: (tx: Transaction, actor: Actor, question: resource_questions, canModerate: boolean) => Promise<T>): Promise<T> {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      const identity = await tx.resource_questions.findUnique({ where: { id }, select: { resource_id: true, course_id: true } });
      if (!identity) throw notFound('Question not found');
      const context = await this.context(current, identity.resource_id, identity.course_id, tx, true);
      // All discussion writes serialize on their resource after the User lock.
      const question = await tx.resource_questions.findUniqueOrThrow({ where: { id } });
      return run(tx, current, question, context.moderator);
    });
  }
  async editQuestion(user: Actor, id: number, data: QuestionEdit): Promise<void> {
    await this.withQuestion(user, id, async (tx, actor, question) => {
      if (question.author_id !== actor.id || question.status !== 'open' || question.is_hidden) throw forbidden('Only the author can edit an open, visible question');
      await tx.resource_questions.update({ where: { id }, data: { ...data, updated_at: new Date() } });
    });
  }
  async moderate(user: Actor, id: number, data: ModerationInput): Promise<void> {
    await this.withQuestion(user, id, async (tx, actor, question, canModerate) => {
      if (!canModerate) throw forbidden('Only the course instructor, public resource owner, or administrator can moderate');
      if (data.status === 'resolved' && question.status !== 'resolved') await notifyUser(tx, question.author_id, 'resolved', { actorId: actor.id,
        courseId: question.course_id ?? undefined, resourceId: question.resource_id, questionId: id });
      await tx.resource_questions.update({ where: { id }, data: { ...data, updated_at: new Date() } });
    });
  }
  async replies(user: Actor, id: number, query: PageQuery) {
    const identity = await this.database.resource_questions.findUnique({ where: { id }, select: { resource_id: true, course_id: true } });
    if (!identity) throw notFound('Question not found');
    await this.context(user, identity.resource_id, identity.course_id);
    const joins = Prisma.sql`FROM resource_question_replies reply JOIN resource_questions q ON q.id=reply.question_id JOIN resources r ON r.id=q.resource_id LEFT JOIN courses c ON c.id=q.course_id`;
    const where = Prisma.sql`q.id=${id} AND ${discussionAccess(user)}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) ${joins} WHERE ${where}`;
    const rows = await this.database.$queryRaw<Record<string, unknown>[]>`SELECT reply.id,reply.question_id,CASE WHEN reply.is_hidden THEN 'This post was removed.' ELSE reply.body END AS body,
      reply.is_hidden,json_build_object('id',u.id,'full_name',u.full_name,'role',u.role) AS author,
      (reply.author_id=${user.id} AND q.status='open' AND NOT reply.is_hidden AND (c.id IS NULL OR c.status<>'archived')) AS can_edit,reply.created_at,reply.updated_at
      ${joins} JOIN users u ON u.id=reply.author_id WHERE ${where} ORDER BY reply.created_at,reply.id OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows, query, Number(totals[0]?.count ?? 0));
  }
  async reply(user: Actor, id: number, body: string) {
    return this.withQuestion(user, id, async (tx, actor, question, canModerate) => {
      if (question.is_hidden) throw conflict('Removed questions cannot receive replies');
      const row = await tx.resource_question_replies.create({ data: { question_id: id, author_id: actor.id, body, is_hidden: false } });
      if (canModerate) await notifyUser(tx, question.author_id, 'reply', { actorId: actor.id, courseId: question.course_id ?? undefined, resourceId: question.resource_id, questionId: id });
      return { id: row.id };
    });
  }
  async editReply(user: Actor, id: number, body?: string): Promise<void> {
    const identity = await this.database.resource_question_replies.findUnique({ where: { id }, select: { question_id: true } });
    if (!identity) throw notFound('Reply not found');
    await this.withQuestion(user, identity.question_id, async (tx, actor, question, canModerate) => {
      const reply = await tx.resource_question_replies.findUniqueOrThrow({ where: { id } });
      if (body === undefined) {
        if (!canModerate && reply.author_id !== actor.id) throw forbidden('You cannot remove this reply');
        await tx.resource_question_replies.update({ where: { id }, data: { is_hidden: true, updated_at: new Date() } });
      } else {
        if (reply.author_id !== actor.id || reply.is_hidden || question.status !== 'open') throw forbidden('Only the author can edit a visible reply on an open question');
        await tx.resource_question_replies.update({ where: { id }, data: { body, updated_at: new Date() } });
      }
    });
  }
}
