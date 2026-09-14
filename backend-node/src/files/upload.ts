import { Request } from 'express';
import Busboy from 'busboy';
import { Readable } from 'node:stream';
import { PrivateStorage } from '../storage/storage.module';
import { ApiError } from '../common/errors';
import { cleanFilename, extensionFor, FileExtension } from './file-validation';

export type StagedUpload = { key: string; size: number; filename: string; extension: FileExtension; mime: string };
export async function receiveUpload(request: Request, storage: PrivateStorage, maximumMb: number): Promise<StagedUpload> {
  const maximum = maximumMb * 1048576;
  let parser: ReturnType<typeof Busboy>;
  try { parser = Busboy({ headers: request.headers, preservePath: true, defParamCharset: 'utf8', limits: { fileSize: maximum + 1, files: 1, fields: 20, fieldSize: 4096, parts: 21 } }); }
  catch { throw new ApiError(422, 'A supported file upload is required.'); }
  let staged: StagedUpload | undefined;
  let failure: unknown;
  let work: Promise<void> | undefined;
  let active: Readable | undefined;
  parser.on('file', (name, stream, information) => {
    active = stream;
    if (name !== 'file') { stream.resume(); return; }
    stream.on('limit', () => { failure = new ApiError(413, `File exceeds the ${maximumMb} MB upload limit.`); });
    try {
      const filename = cleanFilename(information.filename);
      const extension = extensionFor(filename);
      work = storage.stage(stream, maximum).then(result => { staged = { ...result, filename, extension, mime: information.mimeType }; }, error => { failure = error; stream.resume(); });
    } catch (error) { failure = error; stream.resume(); }
  });
  parser.on('filesLimit', () => { failure = new ApiError(422, 'Upload exactly one file.'); });
  parser.on('partsLimit', () => { failure = new ApiError(422, 'Too many multipart parts.'); });
  const aborted = () => { active?.destroy(new Error('Upload disconnected')); parser.destroy(new Error('Upload disconnected')); };
  request.once('aborted', aborted);
  try {
    await new Promise<void>((resolve, reject) => {
      parser.once('close', resolve);
      parser.once('error', () => { active?.destroy(); reject(new ApiError(422, 'The upload could not be read.')); });
      request.pipe(parser);
    });
    await work;
    if (failure) throw failure;
    if (!staged) throw new ApiError(422, 'A supported file upload is required.');
    return staged;
  } catch (error) {
    await work;
    if (staged) await storage.delete(staged.key);
    throw error;
  } finally { request.removeListener('aborted', aborted); request.unpipe(parser); }
}
