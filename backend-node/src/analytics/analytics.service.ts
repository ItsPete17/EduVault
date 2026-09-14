import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { forbidden } from '../common/errors';
import { resourceAccess } from '../resources/access.policy';

export const monthStart = (): Date => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); };
export const numbers = (values: Record<string, bigint | number>): Record<string, number> => Object.fromEntries(Object.entries(values).map(([key,value]) => [key,Number(value)]));
@Injectable()
export class AnalyticsService {
  constructor(private readonly database: Database) {}
  async personal(user: Actor) {
    const start = monthStart();
    const rows = await this.database.$queryRaw<Record<string,bigint>[]>`SELECT
      (SELECT count(*) FROM saved_resources s JOIN resources r ON r.id=s.resource_id WHERE s.user_id=${user.id} AND ${resourceAccess(user, true)}) AS saved_resources,
      (SELECT count(*) FROM download_history WHERE user_id=${user.id}) AS total_downloads,
      (SELECT count(*) FROM download_history WHERE user_id=${user.id} AND downloaded_at>=${start}) AS downloads_this_month,
      (SELECT count(*) FROM resource_view_history WHERE user_id=${user.id}) AS total_views,
      (SELECT count(*) FROM resource_view_history WHERE user_id=${user.id} AND viewed_at>=${start}) AS views_this_month`;
    return numbers(rows[0]!);
  }
  async engagement(user: Actor, administrator: boolean) {
    if (user.role !== (administrator ? 'admin' : 'lecturer')) throw forbidden();
    const where = administrator ? Prisma.sql`TRUE` : Prisma.sql`r.uploader_id=${user.id}`;
    const start = monthStart();
    const status = await this.database.$queryRaw<{ status: 'pending'|'approved'|'rejected'|'archived'; count: bigint }[]>`SELECT r.status,count(*) FROM resources r WHERE ${where} GROUP BY r.status`;
    const resources = { pending: 0, approved: 0, rejected: 0, archived: 0, total: 0 };
    for (const row of status) { resources[row.status] = Number(row.count); resources.total += Number(row.count); }
    const totals = await this.database.$queryRaw<Record<string,bigint>[]>`SELECT
      (SELECT count(*) FROM download_history h JOIN resources r ON r.id=h.resource_id WHERE ${where}) AS total_downloads,
      (SELECT count(*) FROM download_history h JOIN resources r ON r.id=h.resource_id WHERE ${where} AND h.downloaded_at>=${start}) AS downloads_this_month,
      (SELECT count(*) FROM resource_view_history h JOIN resources r ON r.id=h.resource_id WHERE ${where}) AS total_views,
      (SELECT count(*) FROM resource_view_history h JOIN resources r ON r.id=h.resource_id WHERE ${where} AND h.viewed_at>=${start}) AS views_this_month`;
    const top = async (views: boolean) => {
      const table = views ? Prisma.sql`resource_view_history h` : Prisma.sql`download_history h`;
      const rows = await this.database.$queryRaw<{ id: number; title: string; status: string; count: bigint }[]>`SELECT r.id,r.title,r.status,count(*) FROM resources r JOIN ${table} ON h.resource_id=r.id
        WHERE ${where} ${administrator ? Prisma.sql`AND r.status='approved'` : Prisma.empty} GROUP BY r.id ORDER BY count(*) DESC,lower(r.title),r.id LIMIT 5`;
      return rows.map(row => ({ ...row, count: Number(row.count) }));
    };
    const result = { resources, ...numbers(totals[0]!), top_downloaded: await top(false), top_viewed: await top(true) };
    if (!administrator) return result;
    const accounts = { student: 0, lecturer: 0, admin: 0, total: 0 };
    const roles = await this.database.users.groupBy({ by: ['role'], _count: true });
    for (const row of roles) { accounts[row.role] = row._count; accounts.total += row._count; }
    return { ...result, accounts };
  }
}
