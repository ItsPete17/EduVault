import { Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AccountService } from '../accounts/account.service';
import { Configuration } from '../config/settings';
import { Database, Prisma } from '../database/database.module';
import { ApiError, conflict } from '../common/errors';
import { audit } from '../common/http';
import { cookieKey, fernetDecrypt, fernetEncrypt } from '../common/fernet';
import { notifyUser } from '../notifications/notices';
import { Actor } from './auth.guard';
import { reauthenticateInput } from './auth.schemas';
import { lockUser } from './identity.repository';
import { randomToken, tokenDigest } from './security';
import { SessionService } from './session.service';
import { GoogleProvider } from './google.provider';

export const googleStart = reauthenticateInput.extend({ remember_me: z.boolean().default(false),purpose: z.enum(['login','link']).default('login') });
export const oauthCookie = 'eduvault_oauth';
const invalid = () => new ApiError(400,'Google sign-in could not be verified.');
const cookieContext = z.object({ state: z.string().min(20).max(200),nonce: z.string().min(20).max(200),verifier: z.string().min(20).max(200),remember: z.boolean() });
@Injectable()
export class GoogleIdentityService {
  constructor(private readonly database: Database,private readonly configuration: Configuration,private readonly accounts: AccountService,
    private readonly sessions: SessionService,private readonly provider: GoogleProvider) {}
  get configured(): boolean { const s = this.configuration.value; return Boolean(s.googleClientId && s.googleClientSecret); }
  private key(): Buffer { return cookieKey('eduvault-oauth:',this.configuration.value.secretKey); }
  async start(data: z.infer<typeof googleStart>, user?: Actor, sid?: string) {
    if (!this.configured) throw new ApiError(503,'Google sign-in is not configured.');
    const state = randomToken(), nonce = randomToken(), verifier = randomToken();
    await this.database.$transaction(async tx => {
      if (data.purpose === 'link') {
        if (!user || !sid) throw new ApiError(401,'Sign in before connecting Google.');
        const current = await lockUser(tx,user.id);
        const session = await tx.user_sessions.findUnique({ where: { id: sid } });
        if (!current?.is_active || !current.email_verified_at || !session || session.user_id !== current.id || session.revoked_at || session.expires_at <= new Date()) throw new ApiError(401,'Sign in before connecting Google.');
        await this.accounts.reauthenticate(tx,current,sid,data.current_password);
        if (await tx.external_identities.findUnique({ where: { user_id_provider: { user_id: current.id,provider: 'google' } } })) throw conflict('Google is already connected.');
      } else if (user) throw conflict('Sign out first, or connect Google from Settings.');
      await tx.oauth_attempts.create({ data: { state_hash: tokenDigest(state,'oauth_state'),user_id: user?.id,session_id: user ? sid : null,expires_at: new Date(Date.now()+600000) } });
    },{ timeout: 20000 });
    const context = fernetEncrypt(this.key(),JSON.stringify({ state,nonce,verifier,remember: data.remember_me }));
    return { url: await this.provider.authorizationUrl(state,nonce,verifier),context };
  }
  async callback(state: string, code: string, rawCookie: unknown, agent: string) {
    let context: z.infer<typeof cookieContext>;
    try {
      if (typeof rawCookie !== 'string') throw invalid();
      context = cookieContext.parse(JSON.parse(fernetDecrypt(this.key(),rawCookie,600)));
      const supplied = Buffer.from(state), expected = Buffer.from(context.state);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) throw invalid();
    } catch { throw invalid(); }
    const digest = tokenDigest(state,'oauth_state');
    const attempt = await this.database.$transaction(async tx => {
      const initial = await tx.oauth_attempts.findUnique({ where: { state_hash: digest } });
      if (!initial) throw invalid();
      if (initial.user_id) await lockUser(tx,initial.user_id);
      const rows = await tx.$queryRaw<{ state_hash: string }[]>`SELECT state_hash FROM oauth_attempts WHERE state_hash=${digest} FOR UPDATE`;
      const current = rows.length ? await tx.oauth_attempts.findUnique({ where: { state_hash: digest } }) : null;
      if (!current || current.consumed_at || current.expires_at <= new Date()) throw invalid();
      await tx.oauth_attempts.update({ where: { state_hash: digest },data: { consumed_at: new Date() } });
      return current;
    }); // Commit single use BEFORE provider I/O, including a failed exchange.
    let profile;
    try { profile = await this.provider.exchange(code,state,context.nonce,context.verifier); }
    catch { audit('google_rejected'); throw invalid(); }
    try {
      return await this.database.$transaction(async tx => {
        if (attempt.user_id) {
          const user = await lockUser(tx,attempt.user_id);
          const session = attempt.session_id ? await tx.user_sessions.findUnique({ where: { id: attempt.session_id } }) : null;
          if (!user?.is_active || !user.email_verified_at || !session || session.user_id !== user.id || session.revoked_at || session.expires_at <= new Date()) throw new ApiError(401,'Sign in again before connecting Google.');
          if (await tx.external_identities.findFirst({ where: { provider: 'google',OR: [{ subject: profile.subject },{ user_id: user.id }] } })) throw conflict('This Google identity cannot be connected.');
          await tx.external_identities.create({ data: { user_id: user.id,provider: 'google',subject: profile.subject } });
          await notifyUser(tx,user.id,'google_connected');
          return { result: 'connected' as const,issued: null };
        }
        const identity = await tx.external_identities.findUnique({ where: { provider_subject: { provider: 'google',subject: profile.subject } } });
        let user;
        if (identity) {
          user = await lockUser(tx,identity.user_id);
          const current = await tx.external_identities.findUnique({ where: { provider_subject: { provider: 'google',subject: profile.subject } } });
          if (!user || current?.user_id !== user.id) throw new ApiError(401,'Google sign-in is unavailable for this account.');
        } else {
          if (await tx.users.findUnique({ where: { email: profile.email } })) throw conflict('Sign in to your existing account, then connect Google in Settings.');
          user = await tx.users.create({ data: { full_name: profile.name || 'Google Student',email: profile.email,hashed_password: null,role: 'student',is_active: true,email_verified_at: new Date() } });
          await tx.external_identities.create({ data: { user_id: user.id,provider: 'google',subject: profile.subject } });
        }
        if (!user.is_active || !user.email_verified_at) throw new ApiError(401,'Google sign-in is unavailable for this account.');
        return { result: 'signed_in' as const,issued: await this.sessions.issueLocked(tx,user,context.remember,agent,'google') };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('This Google identity cannot be connected.');
      throw error;
    }
  }
}
