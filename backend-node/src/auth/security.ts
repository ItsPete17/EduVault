import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { jwtVerify, SignJWT } from 'jose';
import { unauthenticated } from '../common/errors';

export const tokenDigest = (raw: string, purpose: string): string => createHash('sha256').update(`${purpose}:${raw}`, 'utf8').digest('hex');
export const randomToken = (): string => randomBytes(32).toString('base64url');
export const sessionId = (): string => randomUUID();
export async function hashPassword(password: string): Promise<string> {
  const encoded = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
  // argon2 0.45 serializes PHC parameters alphabetically (m,p,t). The existing
  // pwdlib Argon2 identifier requires the conventional m,t,p order. Only reorder
  // named parameters: salt, digest, algorithm/version and work factors are intact.
  return encoded.replace(/(\$m=\d+),p=(\d+),t=(\d+)\$/, '$1,t=$3,p=$2$');
}
let dummyHash: Promise<string> | undefined;
export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  const hash = encoded ?? await (dummyHash ??= hashPassword('eduvault-dummy-password'));
  try { const valid = await argon2.verify(hash, password); return Boolean(encoded) && valid; }
  catch { return false; }
}
export async function accessToken(secret: string, user: { id: number; role: string }, sid: string, seconds: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ sub: String(user.id), role: user.role, sid, iat: now, exp: now + seconds })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).sign(new TextEncoder().encode(secret));
}
export async function decodeAccess(secret: string, token: string): Promise<{ userId: number; sessionId: string }> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'], requiredClaims: ['sub', 'role', 'sid', 'exp'] });
    if (typeof payload.sub !== 'string' || !/^\d+$/.test(payload.sub) || !['student', 'lecturer', 'admin'].includes(String(payload.role)) || typeof payload.sid !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(payload.sid)) throw new Error();
    const userId = Number(payload.sub);
    if (payload.iat !== undefined && (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || Math.trunc(payload.iat) > Math.floor(Date.now()/1000))) throw new Error();
    if (!Number.isSafeInteger(userId) || userId < 1 || userId > 2147483647) throw new Error();
    return { userId, sessionId: payload.sid };
  } catch { throw unauthenticated(); }
}
export function deviceLabel(agent: string): string {
  const ua = agent.slice(0, 1000).toLowerCase();
  const browser = [['edg/', 'Edge'], ['firefox/', 'Firefox'], ['chrome/', 'Chrome'], ['safari/', 'Safari']].find(([key]) => ua.includes(key!))?.[1] ?? 'Browser';
  const platform = [['android', 'Android'], ['iphone', 'iOS'], ['ipad', 'iOS'], ['windows', 'Windows'], ['macintosh', 'macOS'], ['linux', 'Linux']].find(([key]) => ua.includes(key!))?.[1] ?? 'Device';
  return `${browser} on ${platform}`;
}
