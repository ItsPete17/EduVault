import { Injectable } from '@nestjs/common';
import { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { Actor, AuthRequest } from '../auth/auth.guard';
import { SessionService } from '../auth/session.service';
import { Configuration } from '../config/settings';
import { Database } from '../database/database.module';
import { ApiError, forbidden, notFound } from '../common/errors';
import { cookieKey, fernetDecrypt, fernetEncrypt } from '../common/fernet';
import { queryBoolean } from '../common/validation';
import { lockedActor } from '../courses/course.service';
import { PrivateStorage } from '../storage/storage.module';
import { ResourceRepository } from '../resources/resource.repository';
import { resourceAccess } from '../resources/access.policy';
import { authorizedFile } from '../files/file-access';
import { contentDisposition } from '../files/file-validation';

export const mediaCookie = 'eduvault_media';
const numericInput = (value: unknown) => typeof value === 'boolean' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : value;
export const progressInput = z.object({ position_seconds: z.preprocess(numericInput,z.number().finite().min(0).max(86400)),
  duration_seconds: z.preprocess(numericInput,z.number().finite().positive().max(86400)).nullable().default(null), ended: queryBoolean.default(false) }).strict();
export type ProgressInput = z.infer<typeof progressInput>;
type ProgressRead = { last_position_seconds: number; max_position_seconds: number; duration_seconds: number | null; first_started_at: Date; last_watched_at: Date; completed_at: Date | null };

export function singleRange(value: string | undefined, size: number): { start: number; length: number; partial: boolean } {
  if (value === undefined) return { start: 0, length: size, partial: false };
  const fail = () => new ApiError(416, 'Requested byte range is unavailable.', { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' });
  const match = value.length <= 100 ? /^bytes=(\d*)-(\d*)$/.exec(value) : null;
  if (!match || (!match[1] && !match[2]) || size <= 0) throw fail();
  const total = BigInt(size);
  let start: bigint, end: bigint;
  if (!match[1]) {
    const suffix = BigInt(match[2]!);
    if (suffix <= 0n) throw fail();
    start = suffix >= total ? 0n : total-suffix; end = total-1n;
  } else {
    start = BigInt(match[1]);
    const last = match[2] ? BigInt(match[2]) : total-1n;
    end = last < total ? last : total-1n;
    if (start >= total || start > end) throw fail();
  }
  return { start: Number(start), length: Number(end-start+1n), partial: true };
}
@Injectable()
export class MediaService {
  constructor(private readonly database: Database, private readonly resources: ResourceRepository, private readonly storage: PrivateStorage,
    private readonly configuration: Configuration, private readonly sessions: SessionService) {}
  private key(): Buffer { return cookieKey('eduvault:media:v1:',this.configuration.value.secretKey); }
  async issue(user: Actor, resourceId: number, fileId: number, request: AuthRequest, response: Response) {
    this.sessions.trustedOrigin(request);
    const file = await authorizedFile(this.database,user,resourceId,fileId);
    if (file.extension !== 'mp4' || file.mime_type !== 'video/mp4') throw new ApiError(422,'Only MP4 attachments support playback.');
    try { const handle = await this.storage.open(file.storage_path); await handle.close(); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw notFound('Attachment file is unavailable.'); throw error; }
    const path = `${this.configuration.value.apiV1Prefix}/resources/${resourceId}/files/${fileId}/stream`;
    const raw = fernetEncrypt(this.key(), JSON.stringify([request.sessionId,user.id,resourceId,fileId]));
    response.cookie(mediaCookie,raw,{ path, maxAge: this.configuration.value.mediaCookieSeconds*1000, httpOnly: true, secure: this.configuration.secureCookies, sameSite: 'lax' });
    response.set('Cache-Control','private, no-store');
    return { stream_path: path, expires_in: this.configuration.value.mediaCookieSeconds };
  }
  private async user(raw: unknown, resourceId: number, fileId: number): Promise<Actor> {
    let sid: string, uid: number;
    try {
      if (typeof raw !== 'string' || raw.length > 1024) throw new Error('Invalid cookie');
      const value: unknown = JSON.parse(fernetDecrypt(this.key(),raw,this.configuration.value.mediaCookieSeconds));
      if (!Array.isArray(value) || value.length !== 4 || typeof value[0] !== 'string' || !Number.isInteger(value[1]) || value[1] < 1 || value[2] !== resourceId || value[3] !== fileId) throw new Error('Invalid cookie');
      [sid,uid] = value as [string,number,number,number];
    } catch { throw new ApiError(401,'Video authorization expired. Reopen the player.'); }
    const session = await this.database.user_sessions.findUnique({ where: { id: sid }, include: { users: true } });
    if (!session || session.user_id !== uid || session.revoked_at || session.expires_at <= new Date() || !session.users.is_active || !session.users.email_verified_at) throw new ApiError(401,'Video session is no longer available.');
    return session.users;
  }
  async stream(resourceId: number, fileId: number, request: Request, response: Response): Promise<void> {
    if (request.get('Origin')) this.sessions.trustedOrigin(request);
    if (request.get('Sec-Fetch-Site') === 'cross-site') throw forbidden('Same-site video playback is required.');
    const user = await this.user(request.cookies?.[mediaCookie],resourceId,fileId);
    const file = await authorizedFile(this.database,user,resourceId,fileId);
    if (file.extension !== 'mp4' || file.mime_type !== 'video/mp4') throw new ApiError(422,'Only MP4 attachments support playback.');
    let handle;
    try { handle = await this.storage.open(file.storage_path); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw notFound('Attachment file is unavailable.'); throw error; }
    try {
      const size = (await handle.stat()).size;
      const range = singleRange(request.get('Range'),size);
      response.status(range.partial ? 206 : 200).set({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(range.length),
        'Cache-Control': 'private, no-store', 'Content-Disposition': contentDisposition(file.original_filename,'mp4','inline') });
      if (range.partial) response.set('Content-Range',`bytes ${range.start}-${range.start+range.length-1}/${size}`);
      if (!range.length) { response.end(); return; }
      await pipeline(handle.createReadStream({ start: range.start, end: range.start+range.length-1, highWaterMark: 1048576, autoClose: false }),response);
    } finally { await handle.close(); }
  }
  async progress(user: Actor, resourceId: number, fileId: number): Promise<ProgressRead | null> {
    const file = await authorizedFile(this.database,user,resourceId,fileId);
    if (file.extension !== 'mp4' || file.mime_type !== 'video/mp4') throw new ApiError(422,'Only MP4 attachments support playback.');
    const rows = await this.database.$queryRaw<ProgressRead[]>`SELECT p.last_position_seconds,p.max_position_seconds,p.duration_seconds,p.first_started_at,p.last_watched_at,p.completed_at
      FROM media_progress p JOIN resource_files f ON f.id=p.resource_file_id JOIN resources r ON r.id=f.resource_id WHERE p.user_id=${user.id} AND f.id=${fileId} AND r.id=${resourceId}
      AND f.extension='mp4' AND f.mime_type='video/mp4' AND ${resourceAccess(user)} AND (r.status<>'archived' OR ${user.role === 'admin'})`;
    return rows[0] ?? null;
  }
  async update(user: Actor, resourceId: number, fileId: number, data: ProgressInput): Promise<ProgressRead> {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx,user);
      await this.resources.locked(tx,resourceId);
      const file = await authorizedFile(tx,current,resourceId,fileId);
      if (file.extension !== 'mp4' || file.mime_type !== 'video/mp4') throw new ApiError(422,'Only MP4 attachments support playback.');
      const now = new Date(), duration = data.duration_seconds, position = duration === null ? data.position_seconds : Math.min(data.position_seconds,duration);
      const completed = duration !== null && position >= duration*.95 ? now : null;
      const rows = await tx.$queryRaw<ProgressRead[]>`INSERT INTO media_progress(user_id,resource_file_id,first_started_at,last_position_seconds,max_position_seconds,duration_seconds,last_watched_at,completed_at)
        VALUES(${user.id},${fileId},${now},${position},${position},${duration},${now},${completed})
        ON CONFLICT(user_id,resource_file_id) DO UPDATE SET
          last_position_seconds=LEAST(EXCLUDED.last_position_seconds,COALESCE(EXCLUDED.duration_seconds,media_progress.duration_seconds,86400)),
          max_position_seconds=GREATEST(media_progress.max_position_seconds,LEAST(EXCLUDED.last_position_seconds,COALESCE(EXCLUDED.duration_seconds,media_progress.duration_seconds,86400))),
          duration_seconds=COALESCE(EXCLUDED.duration_seconds,media_progress.duration_seconds),last_watched_at=EXCLUDED.last_watched_at,updated_at=EXCLUDED.last_watched_at,
          completed_at=COALESCE(media_progress.completed_at,CASE WHEN LEAST(EXCLUDED.last_position_seconds,COALESCE(EXCLUDED.duration_seconds,media_progress.duration_seconds,86400))>=COALESCE(EXCLUDED.duration_seconds,media_progress.duration_seconds)*.95 THEN EXCLUDED.last_watched_at END)
        RETURNING last_position_seconds,max_position_seconds,duration_seconds,first_started_at,last_watched_at,completed_at`;
      return rows[0]!;
    });
  }
}
