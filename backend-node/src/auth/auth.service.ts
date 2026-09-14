import { Injectable } from '@nestjs/common';
import { Configuration } from '../config/settings';
import { Database, Prisma } from '../database/database.module';
import { ApiError } from '../common/errors';
import { codePointLength, normalizeEmail } from '../common/text';
import { AccountService } from '../accounts/account.service';
import { hashPassword, verifyPassword } from './security';
import { Login, Registration } from './auth.schemas';
import { lockUser, safeUser } from './identity.repository';
import { SessionService } from './session.service';

@Injectable()
export class AuthenticationService {
  constructor(private readonly database: Database, private readonly configuration: Configuration,
    private readonly accounts: AccountService, private readonly sessions: SessionService) {}
  async register(data: Registration) {
    if (this.configuration.value.emailBackend === 'disabled') throw new ApiError(503, 'Account email delivery is not configured.');
    let user;
    try {
      user = await this.database.users.create({ data: { full_name: data.full_name, email: data.email,
        hashed_password: await hashPassword(data.password), role: 'student', is_active: true, email_verified_at: null } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'Unable to create an account with these details');
      throw error;
    }
    await this.accounts.sendToken(user.email, 'verify_email');
    return safeUser(user);
  }
  async login(data: Login, userAgent: string) {
    const invalid = () => new ApiError(401, 'Invalid email or password.', { 'WWW-Authenticate': 'Bearer' });
    if (codePointLength(data.username) > 320 || codePointLength(data.password) > 128) throw invalid();
    const initial = await this.database.users.findUnique({ where: { email: normalizeEmail(data.username) } });
    if (!await verifyPassword(data.password, initial?.hashed_password ?? null) || !initial?.is_active) throw invalid();
    const result = await this.database.$transaction(async tx => {
      const user = await lockUser(tx, initial.id);
      if (!user?.is_active || !await verifyPassword(data.password, user.hashed_password)) throw invalid();
      if (!user.email_verified_at) throw new ApiError(403, { code: 'verification_required', message: 'Email verification required.' });
      return this.sessions.issueLocked(tx, user, data.remember_me, userAgent);
    }, { timeout: 20000 });
    return { ...result, token: await this.sessions.access(result.user, result.session) };
  }
}
