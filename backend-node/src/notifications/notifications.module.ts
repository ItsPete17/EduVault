import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Get, HttpCode, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { notifications } from '../generated/prisma/client';
import { notFound } from '../common/errors';
import { idPipe, page, pageQuery, queryBoolean, QueryContract } from '../common/validation';
import { courseAccess, resourceAccess } from '../resources/access.policy';

const querySchema = pageQuery.extend({ unread_only: queryBoolean.default(false) });
@Injectable()
export class NotificationService {
  constructor(private readonly database: Database) {}
  async list(user: Actor, query: z.infer<typeof querySchema>) {
    const where = Prisma.sql`n.user_id=${user.id} ${query.unread_only ? Prisma.sql`AND n.read_at IS NULL` : Prisma.empty}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM notifications n WHERE ${where}`;
    const rows = await this.database.$queryRaw<(notifications & { allowed: boolean })[]>`SELECT n.*,
      ((n.course_id IS NULL OR EXISTS(SELECT 1 FROM courses c WHERE c.id=n.course_id AND ${courseAccess(user)})) AND
       (n.resource_id IS NULL OR EXISTS(SELECT 1 FROM resources r WHERE r.id=n.resource_id AND ${resourceAccess(user)}))) AS allowed
      FROM notifications n WHERE ${where} ORDER BY n.created_at DESC,n.id DESC OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    const items = rows.map(row => {
      let target: string | null = null;
      if (row.allowed) {
        if (row.resource_id !== null) target = `/resources/${row.resource_id}${row.course_id !== null ? `?courseId=${row.course_id}` : ''}`;
        else if (row.course_id !== null) target = `/classes/${row.course_id}`;
        else if (row.type === 'lecturer_request_new' && user.role === 'admin') target = '/admin/lecturer-requests';
        else if (['lecturer_request_approved','lecturer_request_rejected'].includes(row.type)) target = '/settings?tab=lecturer';
        else if (['email_verified','password_reset','password_changed','sessions_revoked','google_connected','google_disconnected'].includes(row.type)) target = '/settings?tab=security';
      }
      return { id: row.id, type: row.type, title: row.title, message: row.message, target_url: target, available: target !== null, read_at: row.read_at, created_at: row.created_at };
    });
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
  async unread(user: Actor) { return { count: await this.database.notifications.count({ where: { user_id: user.id, read_at: null } }) }; }
  async mark(user: Actor, id?: number): Promise<void> {
    await this.database.$transaction(async tx => {
      const where = { user_id: user.id, ...(id === undefined ? {} : { id }) };
      if (id !== undefined && !await tx.notifications.findFirst({ where })) throw notFound('Notification not found');
      await tx.notifications.updateMany({ where: { ...where, read_at: null }, data: { read_at: new Date(), updated_at: new Date() } });
    });
  }
}
@ApiTags('Notifications') @ApiBearerAuth() @Controller('notifications')
class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}
  @ResponseContract(Read.Page_NotificationRead_, 200)
  @Get() list(@CurrentUser() user: Actor, @QueryContract(querySchema) query: z.infer<typeof querySchema>) { return this.notifications.list(user, query); }
  @ResponseContract(Extra.Count, 200)
  @Get('unread-count') unread(@CurrentUser() user: Actor) { return this.notifications.unread(user); }
  @Post('read-all') @HttpCode(204) all(@CurrentUser() user: Actor) { return this.notifications.mark(user); }
  @Patch(':notification_id/read') @HttpCode(204) mark(@CurrentUser() user: Actor, @Param('notification_id', idPipe) id: number) { return this.notifications.mark(user, id); }
}
@Module({ controllers: [NotificationsController], providers: [NotificationService], exports: [NotificationService] })
export class NotificationsModule {}
