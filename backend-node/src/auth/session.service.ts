import { Injectable } from '@nestjs/common';
import { Request, Response } from 'express';
import { Configuration } from '../config/settings';
import { Database, Transaction } from '../database/database.module';
import { user_sessions } from '../generated/prisma/client';
import { ApiError, forbidden, unauthenticated } from '../common/errors';
import { Actor } from './auth.guard';
import { accessToken, deviceLabel, randomToken, sessionId, tokenDigest } from './security';
import { lockUser, revokeSessions } from './identity.repository';
import { notifyUser } from '../notifications/notices';

export const refreshCookie = 'eduvault_refresh';
@Injectable()
export class SessionService {
  constructor(private readonly database: Database, private readonly configuration: Configuration) {}
  trustedOrigin(request: Request): void {
    if (!this.configuration.value.corsOrigins.includes(request.get('Origin') ?? '')) throw forbidden('A trusted application origin is required.');
  }
  setCookie(response: Response, raw: string, session: user_sessions): void {
    response.cookie(refreshCookie, raw, { httpOnly: true, secure: this.configuration.secureCookies, sameSite: 'lax',
      path: this.configuration.value.apiV1Prefix + '/auth', maxAge: session.remember_me ? Math.max(0, Math.floor((session.expires_at.getTime() - Date.now()) / 1000)) * 1000 : undefined });
    response.set('Cache-Control', 'no-store');
  }
  clearCookie(response: Response): void {
    response.clearCookie(refreshCookie, { httpOnly: true, secure: this.configuration.secureCookies, sameSite: 'lax', path: this.configuration.value.apiV1Prefix + '/auth' });
    response.set('Cache-Control', 'no-store');
  }
  async access(user: Actor, session: user_sessions) {
    const seconds = Math.max(1, Math.min(this.configuration.value.accessTokenExpireMinutes * 60, Math.floor((session.expires_at.getTime() - Date.now()) / 1000)));
    return { access_token: await accessToken(this.configuration.value.secretKey, user, session.id, seconds), token_type: 'bearer', expires_in: seconds };
  }
  async issueLocked(tx: Transaction, user: Actor, remember: boolean, agent: string, method = 'password') {
    if (!user.is_active || !user.email_verified_at) throw unauthenticated();
    const now = new Date();
    const settings = this.configuration.value;
    const active = await tx.user_sessions.findMany({ where: { user_id: user.id, revoked_at: null, expires_at: { gt: now } }, orderBy: { created_at: 'desc' }, take: 100 });
    if (active.length >= 100) await revokeSessions(tx, user.id, { sessionId: active.at(-1)!.id });
    const session = await tx.user_sessions.create({ data: { id: sessionId(), user_id: user.id, created_at: now, last_seen_at: now,
      expires_at: new Date(now.getTime() + (remember ? settings.rememberedSessionDays * 86400 : settings.sessionHours * 3600) * 1000),
      device_label: deviceLabel(agent), auth_method: method, remember_me: remember } });
    const raw = randomToken();
    await tx.refresh_credentials.create({ data: { token_hash: tokenDigest(raw, 'refresh'), session_id: session.id, created_at: now } });
    const updated = await tx.users.update({ where: { id: user.id }, data: { last_login_at: now, updated_at: now } });
    return { user: updated, raw, session };
  }
  async refresh(raw: unknown) {
    if (typeof raw !== 'string' || !raw || raw.length > 200) throw unauthenticated();
    const digest = tokenDigest(raw, 'refresh');
    const initial = await this.database.refresh_credentials.findUnique({ where: { token_hash: digest }, include: { user_sessions: true } });
    if (!initial) throw unauthenticated();
    const result = await this.database.$transaction(async tx => {
      const user = await lockUser(tx, initial.user_sessions.user_id);
      const session = await tx.user_sessions.findUnique({ where: { id: initial.session_id } });
      const credential = await tx.refresh_credentials.findUnique({ where: { token_hash: digest } });
      if (!session || !credential) throw unauthenticated();
      if (credential.used_at) {
        await revokeSessions(tx, session.user_id, { sessionId: session.id });
        return null; // Commit revocation BEFORE emitting 401; throwing here would roll it back.
      }
      if (!user?.is_active || !user.email_verified_at || session.revoked_at || session.expires_at <= new Date()) throw unauthenticated();
      const now = new Date();
      const replacement = randomToken();
      await tx.refresh_credentials.update({ where: { token_hash: digest }, data: { used_at: now } });
      await tx.user_sessions.update({ where: { id: session.id }, data: { last_seen_at: now } });
      await tx.refresh_credentials.create({ data: { token_hash: tokenDigest(replacement, 'refresh'), session_id: session.id, created_at: now } });
      return { user, raw: replacement, session };
    });
    if (!result) throw unauthenticated();
    return { ...result, token: await this.access(result.user, result.session) };
  }
  async logout(raw: unknown): Promise<void> {
    if (typeof raw !== 'string' || !raw || raw.length > 200) return;
    const credential = await this.database.refresh_credentials.findUnique({ where: { token_hash: tokenDigest(raw, 'refresh') }, include: { user_sessions: true } });
    if (!credential) return;
    await this.database.$transaction(async tx => { await lockUser(tx, credential.user_sessions.user_id); await revokeSessions(tx, credential.user_sessions.user_id, { sessionId: credential.session_id }); });
  }
  async list(user: Actor, currentId: string) {
    const rows = await this.database.user_sessions.findMany({ where: { user_id: user.id, revoked_at: null, expires_at: { gt: new Date() } }, orderBy: { created_at: 'desc' }, take: 100 });
    return rows.map(row => ({ id: row.id, current: row.id === currentId, device_label: row.device_label, auth_method: row.auth_method,
      created_at: row.created_at, last_seen_at: row.last_seen_at, expires_at: row.expires_at }));
  }
  async revoke(user: Actor, currentId: string, options: { target?: string; others?: boolean } = {}): Promise<void> {
    await this.database.$transaction(async tx => {
      await lockUser(tx, user.id);
      if (options.target) {
        const target = await tx.user_sessions.findUnique({ where: { id: options.target } });
        if (!target || target.user_id !== user.id) throw new ApiError(404, 'Session not found');
      }
      await revokeSessions(tx, user.id, { sessionId: options.target, exceptId: options.others ? currentId : undefined });
      await notifyUser(tx, user.id, 'sessions_revoked');
    });
  }
}
