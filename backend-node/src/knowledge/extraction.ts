import { open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fromBuffer, Entry, ZipFile } from 'yauzl';
import { SaxesParser, SaxesTagNS } from 'saxes';

export type ExtractionLimits = { pages: number; chars: number; chunks: number; chunkChars: number; maximumBytes: number };
export type TextChunk = { locator: string; text: string };
export type ExtractionResult = { chunks: TextChunk[]; contentHash: string };
const partLimit = 2*1048576;
const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const presentationNs = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const drawingNs = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const relationshipNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xml(raw: Buffer, openTag: (tag: SaxesTagNS) => void, text: (value: string) => void = () => {}, closeTag: (tag: SaxesTagNS) => void = () => {}): void {
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('Document type declarations are forbidden'); });
  parser.on('opentag',openTag); parser.on('text',text); parser.on('cdata',text); parser.on('closetag',closeTag);
  parser.on('error', () => { throw new Error('Invalid document XML'); });
  parser.write(new TextDecoder('utf-8',{ fatal: true }).decode(raw)).close();
}
async function archive(raw: Buffer): Promise<{ zip: ZipFile; entries: Map<string,Entry> }> {
  const zip = await new Promise<ZipFile>((resolve,reject) => fromBuffer(raw,{ lazyEntries: true, autoClose: false },(error,result) => error || !result ? reject(new Error('Invalid archive')) : resolve(result)));
  const entries = new Map<string,Entry>();
  let expanded = 0;
  try {
    await new Promise<void>((resolve,reject) => {
      zip.on('error',reject);
      zip.on('entry',(entry: Entry) => {
        expanded += entry.uncompressedSize;
        if (entries.size >= 2000 || expanded > 25*1048576 || entries.has(entry.fileName) || (entry.generalPurposeBitFlag & 1)) { reject(new Error('Archive safety limit')); return; }
        entries.set(entry.fileName,entry); zip.readEntry();
      });
      zip.on('end',resolve); zip.readEntry();
    });
    return { zip,entries };
  } catch (error) { zip.close(); throw error; }
}
async function part(zip: ZipFile, entries: Map<string,Entry>, name: string): Promise<Buffer> {
  const entry = entries.get(name);
  if (!entry || entry.uncompressedSize > partLimit) throw new Error('Missing or oversized document part');
  const stream = await new Promise<NodeJS.ReadableStream>((resolve,reject) => zip.openReadStream(entry,(error,result) => error || !result ? reject(new Error('Invalid document part')) : resolve(result)));
  const chunks: Buffer[] = []; let length = 0;
  for await (const value of stream) {
    const chunk = value as Buffer; length += chunk.length;
    if (length > partLimit) throw new Error('Oversized document part');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,length);
}
async function* sections(raw: Buffer, extension: string, limits: ExtractionLimits): AsyncGenerator<TextChunk> {
  if (extension === 'pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(raw), verbosity: 0, stopAtErrors: true, useWasm: false, useWorkerFetch: false,
      disableFontFace: true, useSystemFonts: false, disableAutoFetch: true, disableStream: true });
    try {
      const document = await task.promise;
      if (document.numPages > limits.pages) throw new Error('PDF page limit');
      for (let index=1;index<=document.numPages;index++) {
        const page = await document.getPage(index);
        const content = await page.getTextContent();
        const pieces: string[] = []; let length = 0;
        for (const item of content.items) {
          if (!('str' in item)) continue;
          length += item.str.length;
          if (length > partLimit) throw new Error('PDF page text limit');
          pieces.push(item.str);
        }
        yield { locator: `Page ${index}`, text: pieces.join(' ') };
        page.cleanup();
      }
    } finally { await task.destroy(); }
    return;
  }
  const { zip,entries } = await archive(raw);
  try {
    if (extension === 'docx') {
      const paragraphs: string[] = []; let current = -1, inText = false;
      xml(await part(zip,entries,'word/document.xml'),tag => {
        if (tag.uri === wordNs && tag.local === 'p') { current = paragraphs.length; paragraphs.push(''); }
        if (tag.uri === wordNs && tag.local === 't') inText = true;
      },value => { if (inText && current >= 0) paragraphs[current] += value; },tag => {
        if (tag.uri === wordNs && tag.local === 't') inText = false;
      });
      for (let index=0;index<paragraphs.length;index++) yield { locator: `Paragraph ${index+1}`, text: paragraphs[index]! };
    } else if (extension === 'pptx') {
      const relations = new Map<string,string>();
      xml(await part(zip,entries,'ppt/_rels/presentation.xml.rels'),tag => {
        if (tag.local === 'Relationship' && tag.attributes.TargetMode?.value !== 'External') {
          const id = tag.attributes.Id?.value, target = tag.attributes.Target?.value;
          if (id && target) relations.set(id,target);
        }
      });
      const slides: string[] = [];
      xml(await part(zip,entries,'ppt/presentation.xml'),tag => {
        if (tag.uri === presentationNs && tag.local === 'sldId') {
          const relationship = Object.values(tag.attributes).find(attribute => attribute.uri === relationshipNs && attribute.local === 'id');
          slides.push(relations.get(relationship?.value ?? '') ?? '');
        }
      });
      if (slides.length > limits.pages) throw new Error('Slide limit');
      for (let index=0;index<slides.length;index++) {
        const target = slides[index]!;
        if (!/^slides\/slide\d+\.xml$/.test(target)) throw new Error('Unsupported slide relationship');
        const pieces: string[] = []; let inText = false;
        xml(await part(zip,entries,'ppt/'+target),tag => { if (tag.uri === drawingNs && tag.local === 't') { inText = true; pieces.push(''); } },
          value => { if (inText) pieces[pieces.length-1] += value; },tag => { if (tag.uri === drawingNs && tag.local === 't') inText = false; });
        yield { locator: `Slide ${index+1}`, text: pieces.join(' ') };
      }
    } else throw new Error('Unsupported format');
  } finally { zip.close(); }
}
export async function extractDocument(path: string, extension: string, limits: ExtractionLimits): Promise<ExtractionResult> {
  const handle = await open(path,'r');
  let raw: Buffer;
  try {
    if ((await handle.stat()).size > limits.maximumBytes) throw new Error('Index size limit');
    const buffer = Buffer.alloc(limits.maximumBytes+1); let offset = 0;
    for (;;) { const { bytesRead } = await handle.read(buffer,offset,buffer.length-offset,offset); if (!bytesRead) break; offset += bytesRead; if (offset > limits.maximumBytes) throw new Error('Index size limit'); }
    raw = buffer.subarray(0,offset);
  } finally { await handle.close(); }
  const chunks: TextChunk[] = []; let total = 0;
  for await (const section of sections(raw,extension,limits)) {
    const clean = section.text.replaceAll('\0','').trim().replace(/\s+/gu,' ');
    if (!clean) continue;
    const characters = [...clean]; total += characters.length;
    if (total > limits.chars) throw new Error('Text budget exceeded');
    for (let offset=0;offset<characters.length;offset+=limits.chunkChars-120) {
      chunks.push({ locator: section.locator,text: characters.slice(offset,offset+limits.chunkChars).join('') });
      if (chunks.length > limits.chunks) throw new Error('Chunk budget exceeded');
      if (offset+limits.chunkChars >= characters.length) break;
    }
  }
  return { chunks,contentHash: createHash('sha256').update(raw).digest('hex') };
}
