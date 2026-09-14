import { CanActivate, ExecutionContext, Global, Injectable, Module, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Configuration } from '../config/settings';
import { ApiError } from './errors';
import { AuthRequest } from '../auth/auth.guard';

type Scope = 'auth' | 'account' | 'upload' | 'join' | 'question' | 'assistant' | 'media' | 'progress' | 'knowledge';
export const RateLimit = (scope: Scope) => SetMetadata('rate:scope', scope);
@Injectable()
export class ProcessLimiter {
  private readonly events = new Map<string, number[]>();
  retry(scope: string, identifier: string, limit: number, window: number, now = performance.now() / 1000): number | null {
    const key = JSON.stringify([scope, identifier]);
    const active = (this.events.get(key) ?? []).filter(time => time > now - window);
    this.events.set(key, active);
    if (active.length >= limit) return Math.max(1, Math.ceil(window - (now - active[0]!)));
    active.push(now);
    return null;
  }
  clear(): void { this.events.clear(); }
}
@Global()
@Module({ providers: [ProcessLimiter],exports: [ProcessLimiter] })
export class LimiterModule {}
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly limiter: ProcessLimiter, private readonly configuration: Configuration) {}
  canActivate(context: ExecutionContext): boolean {
    const scope = this.reflector.getAllAndOverride<Scope | undefined>('rate:scope', [context.getHandler(), context.getClass()]);
    const settings = this.configuration.value;
    if (!scope || !settings.rateLimitEnabled) return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const budgets: Record<Scope, [number, number]> = {
      auth: [settings.authRateLimitRequests, settings.authRateLimitWindowSeconds],
      account: [settings.accountRateLimitRequests, settings.accountRateLimitWindowSeconds],
      upload: [settings.uploadRateLimitRequests, settings.uploadRateLimitWindowSeconds],
      join: [settings.joinRateLimitRequests, settings.courseRateLimitWindowSeconds],
      question: [settings.questionRateLimitRequests, settings.courseRateLimitWindowSeconds],
      assistant: [settings.aiRateLimitRequests, settings.aiRateLimitWindowSeconds],
      media: [30, settings.aiRateLimitWindowSeconds], progress: [120, settings.aiRateLimitWindowSeconds], knowledge: [6, settings.aiRateLimitWindowSeconds],
    };
    const name = scope === 'auth' ? `auth:${request.path.split('/').at(-1)}` : scope === 'account' ? `account:${request.path}` : scope;
    const identifier = ['assistant', 'media', 'progress', 'knowledge'].includes(scope) ? String(request.actor?.id ?? 'unknown') : request.socket.remoteAddress ?? 'unknown';
    const [limit, window] = budgets[scope];
    const retry = this.limiter.retry(name, identifier, limit, window);
    if (retry !== null) throw new ApiError(429, 'Too many requests. Please try again later.', { 'Retry-After': String(retry) });
    return true;
  }
}
