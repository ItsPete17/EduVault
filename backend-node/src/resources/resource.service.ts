import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { lockUser } from '../auth/identity.repository';
import { Database, Prisma, Transaction } from '../database/database.module';
import { courses, resources } from '../generated/prisma/client';
import { conflict, forbidden, notFound } from '../common/errors';
import { courseAccess } from './access.policy';
import { ResourceCreate, ResourceUpdate } from './resource.schemas';
import { ResourceRepository, resourceIncludes, resourceRead } from './resource.repository';

export function requireOwner(user: Actor, row: resources): void {
  if (user.role !== 'admin' && (user.role !== 'lecturer' || row.uploader_id !== user.id)) throw forbidden('You do not have permission to modify this resource');
}
export async function courseMutation(tx: Transaction, row: resources, user: Actor): Promise<void> {
  if (user.role === 'admin' || row.visibility === 'public') return;
  await tx.$queryRaw`SELECT c.id FROM courses c JOIN resource_courses rc ON rc.course_id=c.id WHERE rc.resource_id=${row.id} ORDER BY c.id FOR UPDATE OF c`;
  const blocked = await tx.$queryRaw<{ id: number }[]>`SELECT c.id FROM courses c JOIN resource_courses rc ON rc.course_id=c.id WHERE rc.resource_id=${row.id} AND (c.status <> 'active' OR NOT (${courseAccess(user)})) LIMIT 1`;
  if (blocked.length) throw conflict('An associated course is archived or no longer taught by you. Ask an administrator to review its audience.');
}
export const materialChange = (row: resources) => ({ status: row.status === 'approved' || row.status === 'rejected' ? 'pending' as const : row.status,
  approved_by: null, approved_at: null, rejection_reason: null, updated_at: new Date() });

@Injectable()
export class ResourceService {
  constructor(private readonly database: Database, private readonly repository: ResourceRepository) {}
  private async catalog(tx: Transaction, categoryId: number, subjectId: number): Promise<void> {
    if (!await tx.categories.findUnique({ where: { id: categoryId } })) throw notFound('Category not found');
    if (!await tx.subjects.findUnique({ where: { id: subjectId } })) throw notFound('Subject not found');
  }
  private async audience(tx: Transaction, user: Actor, visibility: string, requested: number[] | undefined, previous: number[]): Promise<number[]> {
    let ids = [...new Set(requested ?? previous)].sort((a,b) => a-b);
    if (visibility === 'public') {
      if (requested?.length) throw conflict('Public resources cannot have private course associations');
      ids = [];
    } else if (!ids.length) throw conflict('Course-only resources require at least one course');
    if (!ids.length) return ids;
    const rows = await tx.$queryRaw<courses[]>`SELECT * FROM courses WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    if (rows.length !== ids.length) throw conflict('One or more courses are unavailable');
    if (user.role !== 'admin') {
      const allowed = await tx.$queryRaw<{ id: number }[]>`SELECT c.id FROM courses c WHERE c.id IN (${Prisma.join(ids)}) AND c.status='active' AND ${courseAccess(user)}`;
      if (allowed.length !== ids.length) throw forbidden('Only active courses you teach may receive this resource');
    }
    return ids;
  }
  async create(user: Actor, data: ResourceCreate) {
    return this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active || !['lecturer', 'admin'].includes(current.role)) throw forbidden('This account can no longer create resources');
      await this.catalog(tx, data.category_id, data.subject_id);
      const ids = await this.audience(tx, current, data.visibility, data.course_ids, []);
      const row = await tx.resources.create({ data: { title: data.title, description: data.description, category_id: data.category_id, subject_id: data.subject_id,
        visibility: data.visibility, uploader_id: user.id, status: 'pending', resource_courses: { create: ids.map(courseId => ({ course_id: courseId })) } }, include: resourceIncludes });
      return resourceRead(row);
    });
  }
  async update(user: Actor, id: number, data: ResourceUpdate) {
    return this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active) throw forbidden();
      const row = await this.repository.locked(tx, id);
      requireOwner(current, row);
      await courseMutation(tx, row, current);
      if (row.status === 'archived' && current.role !== 'admin') throw conflict('Archived resources cannot be edited or restored by lecturers');
      const { course_ids: requested, visibility, ...metadata } = data;
      const previous = (await tx.resource_courses.findMany({ where: { resource_id: id }, orderBy: { course_id: 'asc' } })).map(link => link.course_id);
      const nextVisibility = visibility ?? row.visibility;
      const ids = visibility !== undefined || requested !== undefined ? await this.audience(tx, current, nextVisibility, requested, previous) : previous;
      await this.catalog(tx, metadata.category_id ?? row.category_id, metadata.subject_id ?? row.subject_id);
      const audienceChanged = row.visibility !== nextVisibility || ids.join(',') !== previous.join(',');
      const changed = audienceChanged || Object.entries(metadata).some(([key,value]) => row[key as keyof resources] !== value);
      if (audienceChanged) {
        await tx.resource_courses.deleteMany({ where: { resource_id: id } });
        if (ids.length) await tx.resource_courses.createMany({ data: ids.map(courseId => ({ resource_id: id, course_id: courseId })) });
      }
      const updated = changed ? await tx.resources.update({ where: { id }, data: { ...metadata, visibility: nextVisibility,
        ...(row.status !== 'archived' ? materialChange(row) : { updated_at: new Date() }) }, include: resourceIncludes })
        : await tx.resources.findUniqueOrThrow({ where: { id }, include: resourceIncludes });
      return resourceRead(updated);
    });
  }
  async archive(user: Actor, id: number): Promise<void> {
    await this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active) throw forbidden();
      const row = await this.repository.locked(tx, id);
      requireOwner(current, row);
      await courseMutation(tx, row, current);
      if (row.status !== 'archived') await tx.resources.update({ where: { id }, data: { status: 'archived', updated_at: new Date() } });
    });
  }
}
