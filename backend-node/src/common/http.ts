import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Injectable, NestMiddleware } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { ApiError } from './errors';

const requestContext = new AsyncLocalStorage<{ requestId: string }>();
// Preserve parser error identity before Nest maps every SyntaxError to a 400.
// Never include the parser's message or attached raw body in a client response.
export function parserErrors(error: unknown, _request: Request, _response: Response, next: NextFunction): void {
  if (error instanceof SyntaxError && (error as SyntaxError & { type?: string }).type === 'entity.parse.failed') {
    const offset = /position (\d+)/.exec(error.message)?.[1];
    next(new ApiError(422, [{ loc: ['body',Number(offset ?? 0)],msg: 'JSON decode error',type: 'json_invalid' }]));
    return;
  }
  next(error);
}
export function audit(event: string, fields: Record<string, string | number | boolean> = {}): void {
  // Call sites supply fixed events and safe IDs; never pass requests, bodies,
  // exception messages, JWTs, provider responses, storage keys or query strings.
  process.stdout.write(JSON.stringify({ time: new Date().toISOString(), event, request_id: requestContext.getStore()?.requestId, ...fields }) + '\n');
}
export function safeException(error: unknown): void {
  const kind = error instanceof Error ? error.constructor.name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 80) : 'UnknownError';
  const sites = error instanceof Error ? (error.stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).map(line => line.replace(/.*[\\/]/, '').replace(/[^A-Za-z0-9_.:() -]/g, '').slice(0, 140)).slice(0, 6).join(' | ') : '';
  audit('exception', { kind, sites });
}

@Injectable()
export class SecurityMiddleware implements NestMiddleware {
  use(request: Request, response: Response, next: NextFunction): void {
    const candidate = request.get('X-Request-ID') ?? '';
    const requestId = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(candidate) ? candidate : randomUUID().replaceAll('-', '');
    response.set({ 'X-Request-ID': requestId, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
    if (request.headers.authorization || request.path.includes('/auth/') || request.path.includes('/account')) response.set('Cache-Control', 'no-store');
    requestContext.run({ requestId }, () => {
      // request.path deliberately excludes the Google callback query and all tokens.
      const path = request.path.slice(0,600);
      response.on('finish', () => audit('request', { method: request.method, path, status: response.statusCode }));
      next();
    });
  }
}

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) { response.destroy(); return; }
    if (error instanceof ApiError) {
      response.set(error.headers).status(error.getStatus()).json(error.getResponse()); return;
    }
    if (error instanceof SyntaxError && (error as SyntaxError & { type?: string }).type === 'entity.parse.failed') {
      const offset = /position (\d+)/.exec(error.message)?.[1];
      response.status(422).json({ detail: [{ loc: ['body',Number(offset ?? 0)],msg: 'JSON decode error',type: 'json_invalid' }] }); return;
    }
    if (error instanceof HttpException && error.getStatus() < 500) {
      // Nest defaults contain statusCode/error/message; retain the FastAPI detail envelope.
      const detail = error.getStatus() === 404 ? 'Not Found' : error.getStatus() === 413 ? 'Request body is too large.' : 'Invalid request.';
      response.status(error.getStatus()).json({ detail }); return;
    }
    safeException(error);
    response.status(500).json({ detail: 'An unexpected server error occurred.', request_id: response.getHeader('X-Request-ID') });
  }
}

// Preserve the reference CORSMiddleware contract, including rejected preflight
// requests (400) and successful preflight bodies (200 / OK), not Express's 204.
export function exactCors(origins: string[]) {
  const methods = ['GET','POST','PUT','PATCH','DELETE','OPTIONS'];
  const headers = ['Accept','Accept-Language','Authorization','Content-Language','Content-Type','X-Request-ID'];
  const lowerHeaders = new Set(headers.map(header => header.toLowerCase()));
  return (request: Request,response: Response,next: NextFunction): void => {
    const origin = request.get('Origin');
    if (origin === undefined) { next(); return; }
    const trusted = origins.includes(origin);
    response.set('Access-Control-Allow-Credentials','true');
    if (request.method === 'OPTIONS' && request.get('Access-Control-Request-Method') !== undefined) {
      response.vary('Origin');
      response.set({ 'Access-Control-Allow-Methods': methods.join(', '),'Access-Control-Max-Age': '600','Access-Control-Allow-Headers': headers.join(', ') });
      const failures: string[] = [];
      if (trusted) response.set('Access-Control-Allow-Origin',origin); else failures.push('origin');
      if (!methods.includes(request.get('Access-Control-Request-Method')!)) failures.push('method');
      const requested = request.get('Access-Control-Request-Headers');
      if (requested !== undefined && requested.split(',').some(header => !lowerHeaders.has(header.trim().toLowerCase()))) failures.push('headers');
      response.status(failures.length ? 400 : 200).type('text/plain').send(failures.length ? 'Disallowed CORS '+failures.join(', ') : 'OK'); return;
    }
    response.set('Access-Control-Expose-Headers','X-Request-ID');
    if (trusted) { response.set('Access-Control-Allow-Origin',origin); response.vary('Origin'); }
    next();
  };
}
