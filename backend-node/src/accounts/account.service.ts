import { Injectable } from '@nestjs/common';
import { normalizeEmail } from '../common/text';
import { Database, Transaction } from '../database/database.module';
import { Configuration } from '../config/settings';
import { Actor } from '../auth/auth.guard';
import { hashPassword, randomToken, tokenDigest, verifyPassword } from '../auth/security';
import { invalidateTokens, lockUser, revokeSessions } from '../auth/identity.repository';
import { ApiError, unauthenticated } from '../common/errors';
import { audit } from '../common/http';
import { notifyUser } from '../notifications/notices';
import { EmailService } from './email.service';

export const neutralMail = { message: 'If an eligible account exists, an email with the next step has been sent.' };
type TokenPurpose = 'verify_email' | 'reset_password';
const invalidLink = () => new ApiError(400, 'This link is invalid, expired, or already used.');

@Injectable()
export class AccountService {
  constructor(private readonly database: Database, private readonly configuration: Configuration, private readonly email: EmailService) {}
  async sendToken(email: string, purpose: TokenPurpose): Promise<void> {
    const initial = await this.database.users.findUnique({ where: { email: normalizeEmail(email) } });
    if (!initial) return;
    const settings = this.configuration.value;
    const result = await this.database.$transaction(async tx => {
      const user = await lockUser(tx, initial.id);
      if (!user?.is_active || settings.emailBackend === 'disabled' || (purpose === 'verify_email' ? user.email_verified_at !== null : user.email_verified_at === null)) return null;
      const now = new Date();
      const latest = await tx.account_tokens.findFirst({ where: { user_id: user.id, purpose }, orderBy: { created_at: 'desc' } });
      if (latest && latest.created_at.getTime() > now.getTime() - 60000) return null;
      const raw = randomToken();
      await invalidateTokens(tx, user.id, purpose);
      await tx.account_tokens.create({ data: { token_hash: tokenDigest(raw, purpose), user_id: user.id, purpose, email: user.email,
        created_at: now, expires_at: new Date(now.getTime() + (purpose === 'verify_email' ? settings.verificationTokenMinutes : settings.resetTokenMinutes) * 60000) } });
      return { raw, email: user.email };
    });
    if (!result) return;
    const page = purpose === 'verify_email' ? '/verify-email' : '/reset-password';
    try { await this.email.deliver(result.email, purpose, settings.frontendUrl + page + '#token=' + result.raw); }
    catch { audit('mail_failed'); }
  }
  async consume(raw: string, purpose: TokenPurpose, password?: string): Promise<void> {
    const digest = tokenDigest(raw, purpose);
    const initial = await this.database.account_tokens.findUnique({ where: { token_hash: digest } });
    if (!initial) throw invalidLink();
    await this.database.$transaction(async tx => {
      const user = await lockUser(tx, initial.user_id);
      const token = await tx.account_tokens.findUnique({ where: { token_hash: digest } });
      if (!user?.is_active || !token || token.consumed_at || token.expires_at <= new Date() || token.purpose !== purpose || token.email !== user.email) throw invalidLink();
      const now = new Date();
      if (purpose === 'verify_email') {
        if (user.email_verified_at) throw invalidLink();
        await tx.users.update({ where: { id: user.id }, data: { email_verified_at: now, updated_at: now } });
      } else {
        if (!user.email_verified_at || password === undefined) throw invalidLink();
        await tx.users.update({ where: { id: user.id }, data: { hashed_password: await hashPassword(password), password_changed_at: now, updated_at: now } });
        await revokeSessions(tx, user.id);
      }
      await invalidateTokens(tx, user.id);
      await notifyUser(tx, user.id, purpose === 'verify_email' ? 'email_verified' : 'password_reset');
    }, { timeout: 20000 });
  }
  async profile(user: Actor) {
    const connected = await this.database.external_identities.findUnique({ where: { user_id_provider: { user_id: user.id, provider: 'google' } } });
    return { id: user.id, full_name: user.full_name, email: user.email, role: user.role, is_active: user.is_active,
      email_verified_at: user.email_verified_at, created_at: user.created_at, last_login_at: user.last_login_at,
      password_changed_at: user.password_changed_at, has_password: user.hashed_password !== null, google_connected: connected !== null };
  }
  async updateProfile(user: Actor, fullName: string) {
    const updated = await this.database.$transaction(async tx => {
      const current = await lockUser(tx, user.id);
      if (!current?.is_active) throw unauthenticated();
      return tx.users.update({ where: { id: user.id }, data: { full_name: fullName, updated_at: new Date() } });
    });
    return this.profile(updated);
  }
  async changePassword(user: Actor, sid: string, current: string, replacement: string): Promise<void> {
    await this.database.$transaction(async tx => {
      const locked = await lockUser(tx, user.id);
      if (!locked?.hashed_password || !await verifyPassword(current, locked.hashed_password)) throw new ApiError(400, 'Current password is incorrect.');
      if (await verifyPassword(replacement, locked.hashed_password)) throw new ApiError(400, 'Choose a different new password.');
      const now = new Date();
      await tx.users.update({ where: { id: user.id }, data: { hashed_password: await hashPassword(replacement), password_changed_at: now, updated_at: now } });
      await invalidateTokens(tx, user.id);
      await revokeSessions(tx, user.id, { exceptId: sid });
      await notifyUser(tx, user.id, 'password_changed');
    }, { timeout: 20000 });
  }
  async reauthenticate(tx: Transaction, user: Actor, sid: string, password: string | null | undefined): Promise<void> {
    if (user.hashed_password) {
      if (!password || !await verifyPassword(password, user.hashed_password)) throw new ApiError(400, 'Confirm your current password.');
    } else {
      const session = await tx.user_sessions.findUnique({ where: { id: sid } });
      if (!session || session.user_id !== user.id || session.revoked_at || session.expires_at <= new Date() || session.auth_method !== 'google' || session.created_at.getTime() < Date.now() - 600000) throw new ApiError(403, 'Sign in with Google again before changing connected accounts.');
    }
  }
  async disconnect(user: Actor, sid: string, password: string | null | undefined): Promise<void> {
    await this.database.$transaction(async tx => {
      const locked = await lockUser(tx, user.id);
      if (!locked) throw unauthenticated();
      if (!locked.hashed_password) throw new ApiError(409, 'Set a password through the recovery email flow before disconnecting Google.');
      await this.reauthenticate(tx, locked, sid, password);
      const identity = await tx.external_identities.findUnique({ where: { user_id_provider: { user_id: user.id, provider: 'google' } } });
      if (!identity) throw new ApiError(404, 'Google is not connected.');
      await tx.external_identities.delete({ where: { id: identity.id } });
      await revokeSessions(tx, user.id, { exceptId: sid });
      await notifyUser(tx, user.id, 'google_disconnected');
    });
  }
}
