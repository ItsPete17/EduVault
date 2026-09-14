import { Configuration } from '../src/config/settings';
import { PrivateStorage } from '../src/storage/storage.module';
import { ExtractionRunner } from '../src/knowledge/extraction.runner';
import { isolated } from './support/context';
import { fixture } from './support/resource-fixture';
import { docxFixture, pdfFixture, zipFixture } from './support/documents';

describe('isolated private document knowledge', () => {
  // Includes a fresh Prisma migration and cold PDF worker/module startup.
  // Parser deadlines remain independently enforced by ExtractionRunner.
  jest.setTimeout(120000);
  test('DOCX, PDF and presentation-order PPTX extract text and server locators; students cannot inspect indexes', () => isolated(async context => {
    const f = await fixture(context);
    const documents = [
      { file: docxFixture('Algorithms use bounded authorized data.'),name: 'notes.docx',mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',text: 'Algorithms use bounded authorized data.',locator: 'Paragraph 1' },
      { file: pdfFixture('A PDF learning resource'),name: 'notes.pdf',mime: 'application/pdf',text: 'A PDF learning resource',locator: 'Page 1' },
      { file: zipFixture({ '[Content_Types].xml': '<Types/>',
        'ppt/presentation.xml': '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="slide-nine"/></p:sldIdLst></p:presentation>',
        'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="slide-nine" Target="slides/slide9.xml"/></Relationships>',
        'ppt/slides/slide9.xml': '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>Slide nine is presented first</a:t></p:sld>' }),
        name: 'slides.pptx',mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',text: 'Slide nine is presented first',locator: 'Slide 1' },
    ];
    for (const document of documents) {
      const file = await f.upload(document.file,document.name,document.mime).expect(201);
      const path = `${f.base}/files/${file.body.id}/knowledge`;
      const status = await context.api.get(path).auth(f.lecturer,{ type: 'bearer' }).expect(200);
      expect(status.body).toMatchObject({ status: 'ready',chunk_count: 1,error_summary: null });
      expect(status.body.content_hash).toBeUndefined();
      const chunks = await context.database.resource_knowledge_chunks.findMany({ where: { resource_knowledge_documents: { resource_file_id: file.body.id } } });
      expect(chunks[0]).toMatchObject({ text: document.text,source_locator: document.locator });
      await context.api.get(path).auth(f.student,{ type: 'bearer' }).expect(403);
    }
    const indexed = await context.database.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM resource_knowledge_chunks WHERE search_vector @@ to_tsquery('simple','Algorithms')`;
    expect(Number(indexed[0]!.count)).toBe(1);
  }));
  test('DTD/external relationships and budgets fail safely; index deletion cascades and worker capacity is bounded', () => isolated(async context => {
    const f = await fixture(context);
    const malicious = docxFixture('&x;','<!DOCTYPE document [<!ENTITY x SYSTEM "file:///private/secret">]>');
    const bad = await f.upload(malicious,'untrusted.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document').expect(201);
    const badStatus = await context.api.get(`${f.base}/files/${bad.body.id}/knowledge`).auth(f.lecturer,{ type: 'bearer' }).expect(200);
    expect(badStatus.body.status).toBe('failed');
    expect(JSON.stringify(badStatus.body)).not.toContain('private/secret');
    await f.approve();
    await context.api.get(`${f.base}/files/${bad.body.id}/download`).auth(f.student,{ type: 'bearer' }).expect(200);
    const good = await f.upload(docxFixture('Ordinary bounded text.'),'valid.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document').expect(201);
    const record = await context.database.resource_files.findUniqueOrThrow({ where: { id: good.body.id } });
    const path = await context.app.get(PrivateStorage).path(record.storage_path);
    const runner = context.app.get(ExtractionRunner);
    const results = await Promise.allSettled([runner.run(path,'docx'),runner.run(path,'docx'),runner.run(path,'docx')]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(2);
    expect(results[2]!.status).toBe('rejected');
    const status = await context.api.post(`${f.base}/files/${good.body.id}/knowledge`).auth(f.lecturer,{ type: 'bearer' }).expect(200);
    expect(status.body.status).toBe('ready');
    context.app.get(Configuration).value.knowledgeMaxChars = 1000;
    const large = await f.upload(docxFixture('x'.repeat(1100)),'over-budget.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document').expect(201);
    const failed = await context.api.get(`${f.base}/files/${large.body.id}/knowledge`).auth(f.lecturer,{ type: 'bearer' }).expect(200);
    expect(failed.body).toMatchObject({ status: 'failed',chunk_count: 0 });
    await context.api.delete(`${f.base}/files/${good.body.id}`).auth(f.lecturer,{ type: 'bearer' }).expect(204);
    expect(await context.database.resource_knowledge_documents.count({ where: { resource_file_id: good.body.id } })).toBe(0);
    expect(await context.database.resource_knowledge_chunks.count()).toBe(0);
  }));
});
