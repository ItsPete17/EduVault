import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Transaction } from '../database/database.module';
import { resource_knowledge_documents } from '../generated/prisma/client';
import { Configuration } from '../config/settings';
import { conflict, forbidden, notFound } from '../common/errors';
import { audit } from '../common/http';
import { lockedActor } from '../courses/course.service';
import { ResourceRepository } from '../resources/resource.repository';
import { courseMutation } from '../resources/resource.service';
import { PrivateStorage } from '../storage/storage.module';
import { ExtractionRunner } from './extraction.runner';
import { TextChunk } from './extraction';

export const supportedKnowledge = new Set(['pdf','docx','pptx']);
export const knowledgeRead = (row: resource_knowledge_documents) => ({ status: row.status,extracted_at: row.extracted_at,
  character_count: row.character_count,chunk_count: row.chunk_count,error_summary: row.error_summary });
@Injectable()
export class KnowledgeService {
  constructor(private readonly database: Database, private readonly resources: ResourceRepository, private readonly storage: PrivateStorage,
    private readonly extraction: ExtractionRunner, private readonly configuration: Configuration) {}
  private async authorize(tx: Transaction, user: Actor, resourceId: number, fileId: number, action = 'index files in') {
    const { current } = await lockedActor(tx,user);
    const resource = await this.resources.locked(tx,resourceId);
    await courseMutation(tx,resource,current);
    if (resource.status === 'archived') throw conflict('This resource is archived and cannot be modified.');
    if (current.role !== 'admin' && (current.role !== 'lecturer' || resource.uploader_id !== current.id)) throw forbidden(`You do not have permission to ${action} this resource.`);
    const file = await tx.resource_files.findFirst({ where: { id: fileId,resource_id: resourceId } });
    if (!file) throw notFound('Attachment not found.');
    return file;
  }
  async status(user: Actor, resourceId: number, fileId: number) {
    return this.database.$transaction(async tx => {
      const file = await this.authorize(tx,user,resourceId,fileId,'inspect indexing for');
      const row = await tx.resource_knowledge_documents.findUnique({ where: { resource_file_id: fileId } });
      return row ? knowledgeRead(row) : { status: supportedKnowledge.has(file.extension) ? 'pending' : 'not_supported',extracted_at: null,character_count: 0,chunk_count: 0,error_summary: null };
    });
  }
  async index(resourceId: number, fileId: number, user?: Actor) {
    const file = user ? await this.database.$transaction(tx => this.authorize(tx,user,resourceId,fileId))
      : await this.database.resource_files.findFirst({ where: { id: fileId,resource_id: resourceId } });
    if (!file) return null;
    let status: 'ready'|'failed'|'not_supported' = 'not_supported', errorSummary: string | null = null, contentHash: string | null = null;
    let chunks: TextChunk[] = [];
    if (supportedKnowledge.has(file.extension)) {
      try {
        if (file.file_size > BigInt(this.configuration.value.knowledgeMaxFileMb*1048576)) throw new Error('Index size limit');
        const result = await this.extraction.run(await this.storage.path(file.storage_path),file.extension);
        chunks = result.chunks; contentHash = result.contentHash; status = chunks.length ? 'ready' : 'failed';
        if (!chunks.length) errorSummary = 'No extractable text. Image-only documents require OCR, which is not supported.';
      } catch {
        status = 'failed'; errorSummary = 'Text extraction unavailable or safety limit exceeded. The attachment remains downloadable.';
        audit('knowledge_failed',{ file_id: fileId });
      }
    }
    // Parsing runs outside row locks. Existing chunks remain visible until the
    // replacement commits, and a concurrently deleted file is never recreated.
    return this.database.$transaction(async tx => {
      if (user) await this.authorize(tx,user,resourceId,fileId);
      else {
        const resource = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM resources WHERE id=${resourceId} FOR UPDATE`;
        if (!resource.length) return null;
      }
      const currentFile = await tx.resource_files.findFirst({ where: { id: fileId,resource_id: resourceId } });
      if (!currentFile || currentFile.storage_path !== file.storage_path) return null;
      const values = { status,extractor_version: 'text-v1',error_summary: errorSummary,content_hash: contentHash,
        character_count: chunks.reduce((total,chunk) => total+[...chunk.text].length,0),chunk_count: chunks.length,extracted_at: new Date() };
      const document = await tx.resource_knowledge_documents.upsert({ where: { resource_file_id: fileId },create: { resource_file_id: fileId,...values },update: values });
      await tx.resource_knowledge_chunks.deleteMany({ where: { knowledge_document_id: document.id } });
      // Raw INSERT leaves the generated tsvector entirely PostgreSQL-owned.
      for (let index=0;index<chunks.length;index++) {
        const chunk = chunks[index]!;
        await tx.$executeRaw`INSERT INTO resource_knowledge_chunks(knowledge_document_id,chunk_index,text,source_locator) VALUES(${document.id},${index},${chunk.text},${chunk.locator})`;
      }
      return knowledgeRead(document);
    });
  }
  async afterUpload(resourceId: number, fileId: number): Promise<void> {
    try { await this.index(resourceId,fileId); }
    catch { audit('knowledge_retry',{ file_id: fileId }); }
  }
}
