import { posix } from 'node:path';
import { open as openZip } from 'yauzl';
import { PrivateStorage } from '../storage/storage.module';
import { ApiError } from '../common/errors';

export const fileTypes = {
  pdf: ['application/pdf'], doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/x-zip-compressed'],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/x-zip-compressed'],
  zip: ['application/zip', 'application/x-zip-compressed'], mp4: ['video/mp4'],
} as const;
export type FileExtension = keyof typeof fileTypes;
export function cleanFilename(filename: string): string {
  const basename = posix.basename(filename.normalize('NFC').replaceAll('\\', '/'));
  let name = [...basename].filter(character => character >= ' ' && character !== '\x7f').join('').trim().replace(/[. ]+$/, '');
  if (!name || ['.', '..'].includes(name)) throw new ApiError(422, 'A valid filename is required.');
  const suffix = posix.extname(name);
  if ([...name].length > 255) name = Array.from(name.slice(0, suffix ? -suffix.length : undefined)).slice(0, Math.max(1, 255 - [...suffix].length)).join('') + suffix;
  return name;
}
export function extensionFor(filename: string): FileExtension {
  const extension = posix.extname(filename).slice(1).toLowerCase();
  if (!Object.hasOwn(fileTypes, extension)) throw new ApiError(422, 'File type is not supported.');
  return extension as FileExtension;
}
export function contentDisposition(filename: string, extension: string, disposition = 'attachment'): string {
  // Control bytes must be removed before constructing an HTTP header.
  // oxlint-disable-next-line no-control-regex
  const ascii = filename.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').replace(/[\x00-\x1F"\\]/g, '').trim() || `attachment.${extension}`;
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase());
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
async function validZip(path: string, extension: FileExtension): Promise<boolean> {
  return new Promise(resolve => {
    openZip(path, { lazyEntries: true, autoClose: true }, (error, archive) => {
      if (error || !archive) { resolve(false); return; }
      let count = 0, contentTypes = false, main = false;
      const done = (valid: boolean) => { archive.close(); resolve(valid); };
      archive.on('error', () => done(false));
      archive.on('entry', entry => {
        if (++count > 20000) { done(false); return; }
        if (entry.fileName === '[Content_Types].xml') contentTypes = true;
        if (entry.fileName === (extension === 'docx' ? 'word/document.xml' : 'ppt/presentation.xml')) main = true;
        archive.readEntry();
      });
      archive.on('end', () => done(extension === 'zip' || (contentTypes && main)));
      archive.readEntry();
    });
  });
}
export async function validateFile(storage: PrivateStorage, key: string, extension: FileExtension, declared: string): Promise<string> {
  const accepted: readonly string[] = fileTypes[extension];
  const mime = declared.split(';')[0]!.trim().toLowerCase();
  const invalid = () => new ApiError(422, 'The uploaded content does not match its file type.');
  if (!['', 'application/octet-stream'].includes(mime) && !accepted.includes(mime)) throw invalid();
  const handle = await storage.open(key);
  let header: Buffer;
  try { const result = await handle.read(Buffer.alloc(32), 0, 32, 0); header = result.buffer.subarray(0, result.bytesRead); }
  finally { await handle.close(); }
  const valid = extension === 'pdf' ? header.subarray(0, 5).toString() === '%PDF-'
    : extension === 'doc' || extension === 'ppt' ? header.subarray(0, 8).equals(Buffer.from('D0CF11E0A1B11AE1', 'hex'))
    : extension === 'mp4' ? header.length >= 12 && header.subarray(4,8).toString() === 'ftyp' && header.readUInt32BE(0) >= 12
    : await validZip(await storage.path(key), extension);
  if (!valid) throw invalid();
  return accepted[0]!;
}
