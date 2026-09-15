import { Injectable } from '@nestjs/common';
import { Database, Prisma } from '../database/database.module';
import { ApiError } from '../common/errors';
import { codePointLength, normalizeEmail } from '../common/text';
import { hashPassword, verifyPassword } from './security';
import { Login, Registration } from './auth.schemas';
import { lockUser, safeUser } from './identity.repository';
import { SessionService } from './session.service';

@Injectable()
export class AuthenticationService {
  constructor(private readonly database: Database, private readonly sessions: SessionService) {}
  async register(data: Registration) {
    let user;
    try {
      user = await this.database.users.create({ data: { full_name: data.full_name, email: data.email,
        hashed_password: await hashPassword(data.password), role: 'student', is_active: true, email_verified_at: new Date() } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409, 'Unable to create an account with these details');
      throw error;
    }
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
      return this.sessions.issueLocked(tx, user, data.remember_me, userAgent);
    }, { timeout: 20000 });
    return { ...result, token: await this.sessions.access(result.user, result.session) };
  }
}
