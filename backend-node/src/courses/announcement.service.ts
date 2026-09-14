import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { notFound } from '../common/errors';
import { page, PageQuery, searchPattern } from '../common/validation';
import { notifyCourse } from '../notifications/notices';
import { courseAccess } from '../resources/access.policy';
import { CourseRepository } from './course.repository';
import { lockedActor } from './course.service';

export const announcementInput = z.object({ title: z.string().trim().min(3).max(180), body: z.string().trim().min(3).max(10000), is_pinned: z.boolean().default(false) }).strict();
export type AnnouncementInput = z.infer<typeof announcementInput>;
const authorInclude = { users: { select: { id: true, full_name: true, role: true } } } satisfies Prisma.course_announcementsInclude;
const read = (row: Prisma.course_announcementsGetPayload<{ include: typeof authorInclude }>) => ({ id: row.id, course_id: row.course_id, title: row.title,
  body: row.body, is_pinned: row.is_pinned, author: row.users, created_at: row.created_at, updated_at: row.updated_at });
@Injectable()
export class AnnouncementService {
  constructor(private readonly database: Database, private readonly courses: CourseRepository) {}
  async list(user: Actor, query: PageQuery, courseId?: number) {
    if (courseId !== undefined) await this.courses.require(user, courseId);
    const where = Prisma.sql`NOT a.is_archived AND ${courseAccess(user)} ${courseId === undefined ? Prisma.sql`AND c.status='active'` : Prisma.sql`AND c.id=${courseId}`}
      ${query.search ? Prisma.sql`AND a.title ILIKE ${searchPattern(query.search)} ESCAPE '\\'` : Prisma.empty}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM course_announcements a JOIN courses c ON c.id=a.course_id WHERE ${where}`;
    const items = await this.database.$queryRaw<Record<string, unknown>[]>`SELECT a.id,a.course_id,a.title,a.body,a.is_pinned,a.created_at,a.updated_at,
      json_build_object('id',u.id,'full_name',u.full_name,'role',u.role) AS author FROM course_announcements a JOIN courses c ON c.id=a.course_id JOIN users u ON u.id=a.author_id
      WHERE ${where} ORDER BY a.is_pinned DESC,a.created_at DESC,a.id DESC OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
  async save(user: Actor, courseId: number, data: AnnouncementInput, id?: number) {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      await this.courses.require(current, courseId, { manage: true, write: true }, tx);
      if (id !== undefined && !await tx.course_announcements.findFirst({ where: { id, course_id: courseId, is_archived: false } })) throw notFound('Announcement not found');
      const row = id === undefined ? await tx.course_announcements.create({ data: { ...data, course_id: courseId, author_id: current.id, is_archived: false }, include: authorInclude })
        : await tx.course_announcements.update({ where: { id }, data: { ...data, updated_at: new Date() }, include: authorInclude });
      if (id === undefined) await notifyCourse(tx, courseId, 'announcement', { actorId: current.id });
      return read(row);
    });
  }
  async archive(user: Actor, courseId: number, id: number): Promise<void> {
    await this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      await this.courses.require(current, courseId, { manage: true, write: true }, tx);
      if (!await tx.course_announcements.findFirst({ where: { id, course_id: courseId, is_archived: false } })) throw notFound('Announcement not found');
      await tx.course_announcements.update({ where: { id }, data: { is_archived: true, updated_at: new Date() } });
    });
  }
}
