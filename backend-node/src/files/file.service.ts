import { Injectable } from '@nestjs/common';
import { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Actor } from '../auth/auth.guard';
import { lockUser } from '../auth/identity.repository';
import { Database, Transaction } from '../database/database.module';
import { resource_files } from '../generated/prisma/client';
import { Configuration } from '../config/settings';
import { ApiError, conflict, forbidden, notFound } from '../common/errors';
import { safeException } from '../common/http';
import { PrivateStorage } from '../storage/storage.module';
import { ResourceRepository } from '../resources/resource.repository';
import { resourceAccess } from '../resources/access.policy';
import { courseMutation, materialChange, requireOwner } from '../resources/resource.service';
import { authorizedFile, fileRead } from './file-access';
import { contentDisposition, validateFile } from './file-validation';
import { receiveUpload } from './upload';
import { KnowledgeService } from '../knowledge/knowledge.service';

@Injectable()
export class FileService {
  constructor(private readonly database: Database, private readonly resources: ResourceRepository,
    private readonly storage: PrivateStorage, private readonly configuration: Configuration, private readonly knowledge: KnowledgeService) {}

  async list(id: number, user?: Actor) {
    // An empty authorized resource and an inaccessible resource remain distinguishable
    // only by a second authorization-only lookup; no metadata crosses snapshots.
    const rows = await this.database.$queryRaw<resource_files[]>`SELECT f.* FROM resource_files f JOIN resources r ON r.id=f.resource_id
      WHERE r.id=${id} AND ${resourceAccess(user)} ORDER BY f.created_at,f.id`;
    if (!rows.length) await this.resources.visible(id, user);
    return rows.map(fileRead);
  }
  private async mutation(tx: Transaction, user: Actor, id: number) {
    const current = await lockUser(tx, user.id);
    if (!current?.is_active) throw forbidden();
    const row = await this.resources.locked(tx, id);
    requireOwner(current, row);
    await courseMutation(tx, row, current);
    if (row.status === 'archived') throw conflict('This resource is archived and cannot be modified.');
    return row;
  }
  async upload(user: Actor, id: number, request: Request) {
    // Do not hold row locks while a client is sending bytes. Repeat all checks
    // under the shared User -> Resource -> Course locks before persistence.
    await this.database.$transaction(tx => this.mutation(tx, user, id));
    const staged = await receiveUpload(request, this.storage, this.configuration.value.maxUploadSizeMb);
    let promoted: string | undefined;
    let committed = false;
    try {
      const mime = await validateFile(this.storage, staged.key, staged.extension, staged.mime);
      const stored = `${randomUUID().replaceAll('-', '')}.${staged.extension}`;
      const result = await this.database.$transaction(async tx => {
        const resource = await this.mutation(tx, user, id);
        const destination = `resources/${id}/${stored}`;
        await this.storage.promote(staged.key, destination);
        promoted = destination;
        const file = await tx.resource_files.create({ data: { resource_id: id, original_filename: staged.filename,
          stored_filename: stored, storage_path: destination, mime_type: mime, extension: staged.extension, file_size: BigInt(staged.size) } });
        await tx.resources.update({ where: { id }, data: materialChange(resource) });
        return file;
      });
      committed = true;
      await this.knowledge.afterUpload(id,result.id);
      return fileRead(result);
    } catch (error) {
      if (promoted && !committed) await this.storage.delete(promoted);
      throw error;
    } finally { await this.storage.delete(staged.key); }
  }
  async transfer(user: Actor, resourceId: number, fileId: number, preview: boolean, response: Response): Promise<void> {
    let handle: FileHandle | undefined;
    try {
      // Serialize the snapshot/event with attachment deletion and review edits.
      // The opened handle is retained after this short transaction, not the lock.
      const file = await this.database.$transaction(async tx => {
        const current = await lockUser(tx, user.id);
        if (!current?.is_active) throw forbidden();
        await this.resources.locked(tx, resourceId);
        const attachment = await authorizedFile(tx, current, resourceId, fileId);
        if (preview && (attachment.extension !== 'pdf' || attachment.mime_type !== 'application/pdf')) throw new ApiError(422, 'This PDF is not available for preview.');
        try { handle = await this.storage.open(attachment.storage_path); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw notFound('Attachment file is unavailable.'); throw error; }
        if (!preview) {
          const resource = attachment.resource;
          await tx.download_history.create({ data: { user_id: current.id, resource_id: resourceId, resource_file_id: fileId,
            resource_title_snapshot: resource.title, category_name_snapshot: resource.category.name,
            subject_name_snapshot: resource.subject.name, subject_code_snapshot: resource.subject.code,
            original_filename_snapshot: attachment.original_filename, extension_snapshot: attachment.extension, file_size_snapshot: attachment.file_size } });
        }
        return attachment;
      });
      response.status(200).set({ 'Content-Type': file.mime_type, 'Content-Length': String(file.file_size),
        'Content-Disposition': contentDisposition(file.original_filename, file.extension, preview ? 'inline' : 'attachment'),
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      const stream = handle!.createReadStream({ highWaterMark: 1048576, autoClose: true });
      handle = undefined; // pipeline owns stream cleanup, including disconnects.
      await pipeline(stream, response);
    } finally { if (handle) await handle.close(); }
  }
  async remove(user: Actor, resourceId: number, fileId: number): Promise<void> {
    let quarantined: string | null = null;
    let original: string | undefined;
    try {
      await this.database.$transaction(async tx => {
        const resource = await this.mutation(tx, user, resourceId);
        const file = await tx.resource_files.findFirst({ where: { id: fileId, resource_id: resourceId } });
        if (!file) throw notFound('Attachment not found.');
        original = file.storage_path;
        quarantined = await this.storage.quarantine(original);
        await tx.resource_files.delete({ where: { id: fileId } });
        await tx.resources.update({ where: { id: resourceId }, data: materialChange(resource) });
      });
    } catch (error) {
      if (quarantined && original) await this.storage.restore(quarantined, original);
      throw error;
    }
    if (quarantined) {
      try { await this.storage.delete(quarantined); }
      catch (error) { safeException(error); }
    }
  }
}
