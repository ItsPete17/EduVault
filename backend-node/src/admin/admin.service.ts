import { Injectable } from '@nestjs/common';
import { Database, Prisma } from '../database/database.module';
import { Actor } from '../auth/auth.guard';
import { invalidateTokens, lockUser, revokeSessions, safeUser } from '../auth/identity.repository';
import { conflict, notFound } from '../common/errors';
import { page, searchPattern } from '../common/validation';
import { AccountService, neutralMail } from '../accounts/account.service';
import { notifyUser } from '../notifications/notices';
import { AdminQuery, AdminUpdate } from './admin.schemas';
import { validateRoleChange } from './role.policy';

@Injectable()
export class AdminService {
  constructor(private readonly database: Database, private readonly accounts: AccountService) {}
  async list(query: AdminQuery) {
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (query.role) conditions.push(Prisma.sql`u.role=${query.role}::user_role`);
    if (query.is_active !== undefined) conditions.push(Prisma.sql`u.is_active=${query.is_active}`);
    if (query.search) conditions.push(Prisma.sql`(u.full_name ILIKE ${searchPattern(query.search)} ESCAPE '\\' OR u.email ILIKE ${searchPattern(query.search)} ESCAPE '\\')`);
    const where = Prisma.join(conditions, ' AND ');
    const count = await this.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM users u WHERE ${where}`;
    const order = query.sort === 'name' ? Prisma.sql`lower(u.full_name),u.id` : Prisma.sql`u.created_at DESC,u.id DESC`;
    const rows = await this.database.$queryRaw<(Actor & { owned: bigint; google: boolean; sessions: bigint })[]>`SELECT u.*,
      (SELECT count(*) FROM resources r WHERE r.uploader_id=u.id) AS owned,
      EXISTS(SELECT 1 FROM external_identities e WHERE e.user_id=u.id AND e.provider='google') AS google,
      (SELECT count(*) FROM user_sessions s WHERE s.user_id=u.id AND s.revoked_at IS NULL AND s.expires_at>now()) AS sessions
      FROM users u WHERE ${where} ORDER BY ${order} OFFSET ${(query.page-1)*query.size} LIMIT ${query.size}`;
    return page(rows.map(user => ({ ...safeUser(user), owned_resource_count: Number(user.owned), has_password: user.hashed_password !== null,
      google_connected: user.google, active_session_count: Number(user.sessions) })), query, Number(count[0]?.count ?? 0));
  }
  async get(id: number) {
    const user = await this.database.users.findUnique({ where: { id } });
    if (!user) throw notFound('Account not found');
    const owned = await this.database.resources.count({ where: { uploader_id: id } });
    return { ...safeUser(user), owned_resource_count: owned, has_password: user.hashed_password !== null, google_connected: null, active_session_count: null };
  }
  async update(actor: Actor, id: number, data: AdminUpdate) {
    await this.database.$transaction(async tx => {
      const user = await lockUser(tx, id);
      if (!user) throw notFound('Account not found');
      if (id === actor.id || user.role === 'admin') throw conflict('Administrator accounts are read-only here. Administrator creation remains CLI-controlled.');
      if (data.role) await validateRoleChange(tx, user, data.role);
      await tx.users.update({ where: { id }, data: { ...data, updated_at: new Date() } });
      if (data.is_active === false) { await revokeSessions(tx, id); await invalidateTokens(tx, id); }
    });
    return this.get(id);
  }
  async security(id: number) {
    const user = await this.database.users.findUnique({ where: { id } });
    if (!user) throw notFound('Account not found.');
    return { ...await this.accounts.profile(user), active_session_count: Math.min(100, await this.database.user_sessions.count({ where: { user_id: id, revoked_at: null, expires_at: { gt: new Date() } } })) };
  }
  async revoke(id: number): Promise<void> {
    await this.database.$transaction(async tx => {
      const user = await lockUser(tx, id);
      if (!user) throw notFound('Account not found.');
      if (user.role === 'admin') throw conflict('Administrator accounts are read-only here.');
      await revokeSessions(tx, id);
      await notifyUser(tx, id, 'sessions_revoked');
    });
  }
  async reset(id: number) {
    const user = await this.database.users.findUnique({ where: { id } });
    if (!user) throw notFound('Account not found.');
    if (user.role === 'admin') throw conflict('Administrator accounts are read-only here.');
    await this.accounts.sendToken(user.email, 'reset_password');
    return neutralMail;
  }
}
