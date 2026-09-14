import { Injectable } from '@nestjs/common';
import { Database, Transaction } from '../database/database.module';
import { Actor } from './auth.guard';

export async function lockUser(tx: Transaction, userId: number): Promise<Actor | null> {
  const rows = await tx.$queryRaw<Actor[]>`SELECT * FROM users WHERE id=${userId} FOR UPDATE`;
  return rows[0] ?? null;
}
export function safeUser(user: Actor) {
  return { id: user.id, full_name: user.full_name, email: user.email, role: user.role, is_active: user.is_active,
    created_at: user.created_at, updated_at: user.updated_at, email_verified_at: user.email_verified_at };
}
export async function revokeSessions(tx: Transaction, userId: number, options: { exceptId?: string; sessionId?: string } = {}) {
  return tx.user_sessions.updateMany({ where: { user_id: userId, revoked_at: null, id: options.sessionId ?? (options.exceptId ? { not: options.exceptId } : undefined) }, data: { revoked_at: new Date() } });
}
export async function invalidateTokens(tx: Transaction, userId: number, purpose?: string) {
  return tx.account_tokens.updateMany({ where: { user_id: userId, consumed_at: null, purpose }, data: { consumed_at: new Date() } });
}
@Injectable()
export class IdentityRepository {
  constructor(readonly database: Database) {}
  byEmail(email: string) { return this.database.users.findUnique({ where: { email } }); }
}
