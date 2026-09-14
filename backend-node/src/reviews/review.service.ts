import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { lockUser } from '../auth/identity.repository';
import { Database, Prisma } from '../database/database.module';
import { ApiError, conflict, forbidden, notFound } from '../common/errors';
import { safeException } from '../common/http';
import { notices, notifyUser } from '../notifications/notices';
import { ResourceRepository } from '../resources/resource.repository';

const include = { users: { select: { id: true, full_name: true } } } satisfies Prisma.resource_reviewsInclude;
type Review = Prisma.resource_reviewsGetPayload<{ include: typeof include }>;
const read = (row: Review) => ({ id: row.id, decision: row.decision, reason: row.reason, reviewer: row.users, created_at: row.created_at });
@Injectable()
export class ReviewService {
  constructor(private readonly database: Database, private readonly resources: ResourceRepository) {}
  async review(user: Actor, resourceId: number, decision: 'approved' | 'rejected', feedback: string | null | undefined) {
    try {
      return await this.database.$transaction(async tx => {
        const current = await lockUser(tx, user.id);
        if (!current?.is_active || current.role !== 'admin') throw forbidden('You do not have permission to review resources.');
        const resource = await this.resources.locked(tx, resourceId);
        if (resource.status === 'archived') throw conflict('Archived resources cannot be reviewed.');
        if (resource.status !== 'pending') throw conflict('This resource has already been reviewed.');
        let reason = feedback ?? null;
        if (decision === 'approved') {
          if (await tx.resource_files.count({ where: { resource_id: resourceId } }) < 1) throw conflict('This resource must contain at least one attachment before approval.');
          reason = null;
        } else {
          if (reason === null) throw new ApiError(422, 'A rejection reason is required.');
          if (reason.length < 10) throw new ApiError(422, 'A rejection reason must contain at least 10 characters.');
        }
        const now = new Date();
        await tx.resources.update({ where: { id: resourceId }, data: { status: decision, approved_by: decision === 'approved' ? user.id : null,
          approved_at: decision === 'approved' ? now : null, rejection_reason: decision === 'rejected' ? reason : null, updated_at: now } });
        const result = await tx.resource_reviews.create({ data: { resource_id: resourceId, reviewer_id: user.id, decision, reason }, include });
        const kind = decision === 'approved' ? 'resource_approved' : 'resource_rejected';
        await notifyUser(tx, resource.uploader_id, kind, { actorId: user.id, resourceId });
        if (decision === 'approved' && resource.visibility === 'course') {
          const [title, message] = notices.resource_approved;
          await tx.$executeRaw`INSERT INTO notifications (user_id,type,title,message,resource_id)
            SELECT DISTINCT ce.user_id,${kind}::text,${title}::text,${message}::text,${resourceId}::integer FROM course_enrollments ce
            JOIN resource_courses rc ON rc.course_id=ce.course_id JOIN users u ON u.id=ce.user_id
            WHERE rc.resource_id=${resourceId} AND ce.status='active' AND u.role='student' AND u.is_active`;
        }
        return read(result);
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      safeException(error);
      throw new ApiError(500, 'The review decision could not be saved safely.');
    }
  }
  async history(user: Actor, resourceId: number) {
    const row = await this.database.resources.findUnique({ where: { id: resourceId } });
    if (!row || (user.role !== 'admin' && !(user.role === 'lecturer' && row.uploader_id === user.id))) throw notFound('Resource not found.');
    const records = await this.database.resource_reviews.findMany({ where: { resource_id: resourceId }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], include });
    return records.map(read);
  }
  async stats(user: Actor) {
    const rows = await this.database.resources.groupBy({ by: ['status'], where: user.role === 'lecturer' ? { uploader_id: user.id } : {}, _count: true });
    const result = { pending: 0, approved: 0, rejected: 0, archived: 0, total: 0 };
    for (const row of rows) { result[row.status] = row._count; result.total += row._count; }
    return result;
  }
}
