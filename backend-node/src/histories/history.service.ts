import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { lockUser } from '../auth/identity.repository';
import { Database, Prisma } from '../database/database.module';
import { ApiError, conflict, notFound, unauthenticated } from '../common/errors';
import { page, PageQuery, searchPattern } from '../common/validation';
import { resourceAccess } from '../resources/access.policy';
import { accessibleRead, ResourceRepository, resourceJoins, resourceJson, ResourceDisplay } from '../resources/resource.repository';

export type HistoryQuery = PageQuery & { sort: 'newest' | 'oldest' };
type EngagementResource = Omit<ResourceDisplay, 'rejection_reason'>;
type SavedItem = { id: number; saved_at: Date; resource: EngagementResource };
function direction(query: HistoryQuery) { return query.sort === 'newest' ? Prisma.sql`DESC` : Prisma.sql`ASC`; }

@Injectable()
export class HistoryService {
  constructor(private readonly database: Database, private readonly resources: ResourceRepository) {}
  async recordView(user: Actor, resourceId: number) {
    return this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active) throw unauthenticated();
      await this.resources.visible(resourceId, current, false, tx);
      const now = new Date();
      const latest = await tx.resource_view_history.findFirst({ where: { user_id: user.id, resource_id: resourceId }, orderBy: [{ viewed_at: 'desc' }, { id: 'desc' }] });
      if (latest && latest.viewed_at.getTime() >= now.getTime() - 60000) return { recorded: false, viewed_at: latest.viewed_at };
      const row = await tx.resource_view_history.create({ data: { user_id: user.id, resource_id: resourceId, viewed_at: now } });
      return { recorded: true, viewed_at: row.viewed_at };
    });
  }
  async views(user: Actor, query: HistoryQuery) {
    const access = resourceAccess(user);
    const where = query.search ? Prisma.sql`h.user_id=${user.id} AND ${access} AND r.title ILIKE ${searchPattern(query.search)} ESCAPE '\\'` : Prisma.sql`h.user_id=${user.id}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM resource_view_history h JOIN resources r ON r.id=h.resource_id WHERE ${where}`;
    const items = await this.database.$queryRaw<{ id: number; viewed_at: Date; available: boolean; resource: EngagementResource | null }[]>`SELECT h.id,h.viewed_at,(${access}) AS available,
      CASE WHEN ${access} THEN ${resourceJson} ELSE NULL END AS resource
      FROM resource_view_history h JOIN resources r ON r.id=h.resource_id ${resourceJoins} WHERE ${where}
      ORDER BY h.viewed_at ${direction(query)},h.id ${direction(query)} OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
  async downloads(user: Actor, query: HistoryQuery) {
    const access = resourceAccess(user, true);
    const where = query.search ? Prisma.sql`h.user_id=${user.id} AND (h.resource_title_snapshot ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR h.original_filename_snapshot ILIKE ${searchPattern(query.search)} ESCAPE '\\')` : Prisma.sql`h.user_id=${user.id}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM download_history h WHERE ${where}`;
    const items = await this.database.$queryRaw<Record<string, unknown>[]>`SELECT h.id,h.downloaded_at,(${access}) AS available,
      CASE WHEN h.resource_title_snapshot IS NOT NULL THEN json_build_object('resource_title',h.resource_title_snapshot,'category_name',h.category_name_snapshot,
        'subject_name',h.subject_name_snapshot,'subject_code',h.subject_code_snapshot,'original_filename',h.original_filename_snapshot,'extension',h.extension_snapshot,'file_size',h.file_size_snapshot) ELSE NULL END AS snapshot,
      CASE WHEN ${access} THEN json_build_object('id',r.id,'title',r.title,'status',r.status,
        'category',json_build_object('id',cat.id,'name',cat.name,'slug',cat.slug),'subject',json_build_object('id',sub.id,'name',sub.name,'code',sub.code)) ELSE NULL END AS resource,
      CASE WHEN ${access} AND f.id IS NOT NULL THEN json_build_object('id',f.id,'original_filename',f.original_filename,'extension',f.extension,'file_size',f.file_size) ELSE NULL END AS file
      FROM download_history h JOIN resources r ON r.id=h.resource_id ${resourceJoins} LEFT JOIN resource_files f ON f.id=h.resource_file_id
      WHERE ${where} ORDER BY h.downloaded_at ${direction(query)},h.id ${direction(query)} OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
  async saved(user: Actor, query: HistoryQuery) {
    const where = Prisma.sql`s.user_id=${user.id} AND ${resourceAccess(user, true)} ${query.search ? Prisma.sql`AND r.title ILIKE ${searchPattern(query.search)} ESCAPE '\\'` : Prisma.empty}`;
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM saved_resources s JOIN resources r ON r.id=s.resource_id WHERE ${where}`;
    const items = await this.database.$queryRaw<SavedItem[]>`SELECT s.id,s.created_at AS saved_at,${resourceJson} AS resource
      FROM saved_resources s JOIN resources r ON r.id=s.resource_id ${resourceJoins} WHERE ${where}
      ORDER BY s.created_at ${direction(query)},s.id ${direction(query)} OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
  async save(user: Actor, resourceId: number) {
    return this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active) throw unauthenticated();
      await this.resources.locked(tx, resourceId);
      const resource = await this.resources.visible(resourceId, current, true, tx);
      const where = { user_id_resource_id: { user_id: user.id, resource_id: resourceId } };
      if (await tx.saved_resources.findUnique({ where })) throw conflict('This resource is already saved.');
      const saved = await tx.saved_resources.create({ data: { user_id: user.id, resource_id: resourceId } });
      const { rejection_reason: _reason, ...summary } = accessibleRead(resource);
      return { id: saved.id, saved_at: saved.created_at, resource: summary };
    });
  }
  async removeSaved(user: Actor, resourceId: number): Promise<void> {
    const result = await this.database.saved_resources.deleteMany({ where: { user_id: user.id, resource_id: resourceId } });
    if (!result.count) throw notFound('Saved resource not found.');
  }
  async savedStatus(user: Actor, value: string) {
    const raw = value.split(',');
    if (raw.some(item => !/^[+-]?\d+$/.test(item.trim()))) throw new ApiError(422, 'resource_ids must be a comma-separated list of positive integers');
    const parsed = raw.map(Number);
    if (parsed.length > 100 || parsed.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new ApiError(422, 'resource_ids must contain 1 to 100 positive integers');
    const ids = [...new Set(parsed)].filter(id => id <= 2147483647).sort((a,b) => a-b);
    if (!ids.length) return { resource_ids: [] };
    const rows = await this.database.$queryRaw<{ resource_id: number }[]>`SELECT s.resource_id FROM saved_resources s JOIN resources r ON r.id=s.resource_id
      WHERE s.user_id=${user.id} AND r.id IN (${Prisma.join(ids)}) AND ${resourceAccess(user, true)} ORDER BY s.resource_id`;
    return { resource_ids: rows.map(row => row.resource_id) };
  }
}
