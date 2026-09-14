import { Actor } from '../auth/auth.guard';
import { Database, Prisma, Transaction } from '../database/database.module';
import { resource_files } from '../generated/prisma/client';
import { notFound } from '../common/errors';
import { resourceAccess } from '../resources/access.policy';
import { ResourceDisplay, resourceJoins, resourceJson } from '../resources/resource.repository';

export type AuthorizedFile = resource_files & { resource: Omit<ResourceDisplay, 'rejection_reason'> };
export async function authorizedFile(database: Database | Transaction, user: Actor, resourceId: number, fileId: number): Promise<AuthorizedFile> {
  const archived = user.role === 'admin' ? Prisma.sql`TRUE` : Prisma.sql`r.status <> 'archived'`;
  const rows = await database.$queryRaw<AuthorizedFile[]>`SELECT f.*,${resourceJson} AS resource FROM resource_files f JOIN resources r ON r.id=f.resource_id ${resourceJoins}
    WHERE r.id=${resourceId} AND f.id=${fileId} AND ${resourceAccess(user)} AND ${archived}`;
  if (!rows[0]) throw notFound('Attachment not found.');
  return rows[0];
}
export const fileRead = (file: resource_files) => ({ id: file.id, original_filename: file.original_filename, mime_type: file.mime_type,
  extension: file.extension, file_size: Number(file.file_size), created_at: file.created_at });
