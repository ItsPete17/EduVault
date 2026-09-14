import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma, Transaction } from '../database/database.module';
import { resources } from '../generated/prisma/client';
import { notFound } from '../common/errors';
import { page, searchPattern } from '../common/validation';
import { courseAccess, resourceAccess } from './access.policy';
import { ResourceQuery } from './resource.schemas';

export const resourceIncludes = { categories: true, subjects: true, users_resources_uploader_idTousers: true } satisfies Prisma.resourcesInclude;
export type ResourceJoined = Prisma.resourcesGetPayload<{ include: typeof resourceIncludes }>;
export function resourceRead(row: ResourceJoined) {
  return { id: row.id, title: row.title, description: row.description, status: row.status, visibility: row.visibility,
    rejection_reason: row.rejection_reason, category: { id: row.categories.id, name: row.categories.name, slug: row.categories.slug },
    subject: { id: row.subjects.id, name: row.subjects.name, code: row.subjects.code },
    uploader: { id: row.users_resources_uploader_idTousers.id, full_name: row.users_resources_uploader_idTousers.full_name },
    created_at: row.created_at, updated_at: row.updated_at };
}
export type ResourceDisplay = ReturnType<typeof resourceRead>;
export type AccessibleResource = resources & Pick<ResourceDisplay, 'category' | 'subject' | 'uploader'>;
export const resourceJoins = Prisma.sql`JOIN categories cat ON cat.id=r.category_id JOIN subjects sub ON sub.id=r.subject_id JOIN users up ON up.id=r.uploader_id`;
export const resourceDisplayColumns = Prisma.sql`json_build_object('id',cat.id,'name',cat.name,'slug',cat.slug) AS category,
  json_build_object('id',sub.id,'name',sub.name,'code',sub.code) AS subject,
  json_build_object('id',up.id,'full_name',up.full_name) AS uploader`;
export const resourceJson = Prisma.sql`json_build_object('id',r.id,'title',r.title,'description',r.description,'status',r.status,'visibility',r.visibility,
  'category',json_build_object('id',cat.id,'name',cat.name,'slug',cat.slug),
  'subject',json_build_object('id',sub.id,'name',sub.name,'code',sub.code),
  'uploader',json_build_object('id',up.id,'full_name',up.full_name),'created_at',r.created_at,'updated_at',r.updated_at)`;
export function accessibleRead(row: AccessibleResource): ResourceDisplay {
  return { id: row.id, title: row.title, description: row.description, status: row.status, visibility: row.visibility,
    rejection_reason: row.rejection_reason, category: row.category, subject: row.subject, uploader: row.uploader,
    created_at: row.created_at, updated_at: row.updated_at };
}
export function resourceOrder(sort: ResourceQuery['sort'], updated = false): Prisma.Sql {
  const time = updated ? Prisma.sql`r.updated_at` : Prisma.sql`r.created_at`;
  return { newest: Prisma.sql`${time} DESC,r.id DESC`, oldest: Prisma.sql`${time},r.id`,
    title_asc: Prisma.sql`lower(r.title),r.id`, title_desc: Prisma.sql`lower(r.title) DESC,r.id DESC` }[sort];
}
@Injectable()
export class ResourceRepository {
  constructor(readonly database: Database) {}
  async locked(tx: Transaction, id: number): Promise<resources> {
    const rows = await tx.$queryRaw<resources[]>`SELECT * FROM resources WHERE id=${id} FOR UPDATE`;
    if (!rows[0]) throw notFound();
    return rows[0];
  }
  async visible(id: number, user?: Actor, approvedOnly = false, tx: Transaction = this.database): Promise<AccessibleResource> {
    // Authorization and all displayed metadata use one PostgreSQL statement snapshot.
    const rows = await tx.$queryRaw<AccessibleResource[]>`SELECT r.*,${resourceDisplayColumns} FROM resources r ${resourceJoins} WHERE r.id=${id} AND ${resourceAccess(user, approvedOnly)}`;
    if (!rows[0]) throw notFound();
    return rows[0];
  }
  async list(query: ResourceQuery, user: Actor | undefined, mode: 'public' | 'mine' | 'manage' | 'review') {
    const terms: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (mode === 'public') terms.push(resourceAccess(user, true));
    else if (mode === 'review') terms.push(Prisma.sql`r.status='pending'`);
    else if (query.status) terms.push(Prisma.sql`r.status=${query.status}::resource_status`);
    if (mode === 'mine') terms.push(Prisma.sql`r.uploader_id=${user!.id}`);
    if (query.category_id) terms.push(Prisma.sql`r.category_id=${query.category_id}`);
    if (query.subject_id) terms.push(Prisma.sql`r.subject_id=${query.subject_id}`);
    if (query.uploader_id) terms.push(Prisma.sql`r.uploader_id=${query.uploader_id}`);
    if (query.visibility) terms.push(Prisma.sql`r.visibility=${query.visibility}`);
    if (query.course_id) terms.push(Prisma.sql`EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=${query.course_id} AND ${courseAccess(user, Prisma.sql`rc.course_id`)})`);
    if (query.search) terms.push(Prisma.sql`(r.title ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR r.description ILIKE ${searchPattern(query.search)} ESCAPE '\\')`);
    const where = Prisma.join(terms, ' AND ');
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM resources r WHERE ${where}`;
    const rows = await this.database.$queryRaw<(AccessibleResource & { attachment_count: bigint })[]>`SELECT r.*,${resourceDisplayColumns},(SELECT count(*) FROM resource_files f WHERE f.resource_id=r.id) AS attachment_count
      FROM resources r ${resourceJoins} WHERE ${where} ORDER BY ${resourceOrder(query.sort, mode === 'review')} OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    const items = rows.map(row => {
      const read = accessibleRead(row);
      if (mode === 'review') {
        const { visibility: _visibility, rejection_reason: _reason, ...queue } = read;
        return { ...queue, attachment_count: Number(row.attachment_count) };
      }
      return read;
    });
    return page(items, query, Number(totals[0]?.count ?? 0));
  }
}
