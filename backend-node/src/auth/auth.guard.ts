import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { users, user_role } from '../generated/prisma/client';
import { Database } from '../database/database.module';
import { Configuration } from '../config/settings';
import { ApiError, forbidden, unauthenticated } from '../common/errors';
import { decodeAccess } from './security';

export type Actor = users;
export interface AuthRequest extends Request { actor?: Actor; sessionId?: string }
export const Public = (optionalAuthentication = false) => SetMetadata('auth:public', optionalAuthentication ? 'optional' : 'public');
export const Roles = (...roles: user_role[]) => SetMetadata('auth:roles', roles);
export const CurrentUser = createParamDecorator((_value: unknown, context: ExecutionContext): Actor | undefined => context.switchToHttp().getRequest<AuthRequest>().actor);

@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly database: Database, private readonly configuration: Configuration) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const publicMode = this.reflector.getAllAndOverride<'optional' | 'public' | undefined>('auth:public', [context.getHandler(), context.getClass()]);
    if (publicMode === 'public') return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const match = authorization?.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      if (publicMode === 'optional') return true;
      throw new ApiError(401, 'Not authenticated', { 'WWW-Authenticate': 'Bearer' });
    }
    const identity = await decodeAccess(this.configuration.value.secretKey, match[1]!);
    const session = await this.database.user_sessions.findUnique({ where: { id: identity.sessionId }, include: { users: true } });
    if (!session || session.user_id !== identity.userId || session.revoked_at || session.expires_at <= new Date() || !session.users.is_active || !session.users.email_verified_at) throw unauthenticated();
    request.actor = session.users;
    request.sessionId = session.id;
    const roles = this.reflector.getAllAndOverride<user_role[] | undefined>('auth:roles', [context.getHandler(), context.getClass()]);
    if (roles && !roles.includes(session.users.role)) throw forbidden();
    return true;
  }
}
