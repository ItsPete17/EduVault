import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { lockUser } from '../auth/identity.repository';
import { Database, Prisma } from '../database/database.module';
import { ApiError, conflict, notFound } from '../common/errors';
import { page, searchPattern } from '../common/validation';
import { notices, notifyUser } from '../notifications/notices';
import { LecturerInput, LecturerQuery, LecturerReview } from './admin.schemas';
import { validateRoleChange } from './role.policy';

const include = { users_lecturer_access_requests_user_idTousers: true } satisfies Prisma.lecturer_access_requestsInclude;
type Record = Prisma.lecturer_access_requestsGetPayload<{ include: typeof include }>;
function read(row: Record) { return { id: row.id, user_id: row.user_id, full_name: row.users_lecturer_access_requests_user_idTousers.full_name,
  email: row.users_lecturer_access_requests_user_idTousers.email, reason: row.reason, department: row.department, staff_identifier: row.staff_identifier,
  status: row.status, review_reason: row.review_reason, reviewed_at: row.reviewed_at, created_at: row.created_at }; }

@Injectable()
export class LecturerRequestService {
  constructor(private readonly database: Database) {}
  async list(user: Actor, query: LecturerQuery, admin = false) {
    const terms: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (!admin) terms.push(Prisma.sql`q.user_id=${user.id}`);
    if (query.status) terms.push(Prisma.sql`q.status=${query.status}`);
    if (query.search) terms.push(Prisma.sql`(u.full_name ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR u.email ILIKE ${searchPattern(query.search)} ESCAPE '\\')`);
    const where = Prisma.join(terms, ' AND ');
    const totals = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM lecturer_access_requests q JOIN users u ON u.id=q.user_id WHERE ${where}`;
    const rows = await this.database.$queryRaw<ReturnType<typeof read>[]>`SELECT q.id,q.user_id,u.full_name,u.email,q.reason,q.department,q.staff_identifier,q.status,q.review_reason,q.reviewed_at,q.created_at
      FROM lecturer_access_requests q JOIN users u ON u.id=q.user_id WHERE ${where} ORDER BY q.created_at DESC,q.id DESC OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows, query, Number(totals[0]?.count ?? 0));
  }
  async submit(user: Actor, data: LecturerInput) {
    return this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (current?.role !== 'student') throw new ApiError(403, 'Only Students may request Lecturer access.');
      if (await tx.lecturer_access_requests.findFirst({ where: { user_id: user.id, status: 'pending' } })) throw conflict('You already have a pending Lecturer request.');
      const [title, message] = notices.lecturer_request_new;
      await tx.$executeRaw`INSERT INTO notifications (user_id,type,title,message) SELECT id,'lecturer_request_new',${title},${message} FROM users WHERE role='admin' AND is_active`;
      const row = await tx.lecturer_access_requests.create({ data: { ...data, user_id: user.id, status: 'pending' }, include });
      return read(row);
    });
  }
  async cancel(user: Actor, id: number): Promise<void> {
    await this.database.$transaction(async tx => {
      await lockUser(tx, user.id);
      const row = await tx.lecturer_access_requests.findUnique({ where: { id } });
      if (!row || row.user_id !== user.id) throw notFound('Request not found.');
      if (row.status !== 'pending') throw conflict('Only a pending request may be cancelled.');
      await tx.lecturer_access_requests.update({ where: { id }, data: { status: 'cancelled', updated_at: new Date() } });
    });
  }
  async review(actor: Actor, id: number, data: LecturerReview) {
    const initial = await this.database.lecturer_access_requests.findUnique({ where: { id } });
    if (!initial) throw notFound('Request not found.');
    return this.database.$transaction(async tx => {
      const user = await lockUser(tx, initial.user_id);
      const row = await tx.lecturer_access_requests.findUnique({ where: { id } });
      if (!row || row.status !== 'pending') throw conflict('This request has already been decided.');
      if (!user?.is_active || user.role !== 'student') throw conflict('The applicant must still be an active Student.');
      const now = new Date();
      if (data.decision === 'approved') {
        await validateRoleChange(tx, user, 'lecturer');
        await tx.users.update({ where: { id: user.id }, data: { role: 'lecturer', updated_at: now } });
      } else if (!data.reason) throw new ApiError(422, 'A rejection reason is required.');
      const updated = await tx.lecturer_access_requests.update({ where: { id }, data: { status: data.decision, review_reason: data.reason,
        reviewer_id: actor.id, reviewed_at: now, updated_at: now }, include });
      await notifyUser(tx, user.id, data.decision === 'approved' ? 'lecturer_request_approved' : 'lecturer_request_rejected');
      return read(updated);
    });
  }
}
