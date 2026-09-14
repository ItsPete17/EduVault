import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import Busboy from 'busboy';
import { ApiError } from '../common/errors';

// OAuth2 password login is a form endpoint, not a JSON endpoint. Keep parsing
// after guards/limits, and never retain or log raw credential-bearing bodies.
@Injectable()
export class LoginFormInterceptor implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    const type = request.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    let fields: Record<string,unknown> = Object.create(null) as Record<string,unknown>;
    if (type === 'application/x-www-form-urlencoded') {
      for (const [key,value] of Object.entries(request.body ?? {})) fields[key] = Array.isArray(value) ? value.at(-1) : value;
    } else if (type === 'multipart/form-data') {
      let parser: ReturnType<typeof Busboy>;
      try { parser = Busboy({ headers: request.headers,limits: { fields: 1000,fieldSize: 1048576,files: 8,parts: 1008 } }); }
      catch { throw new ApiError(400,'Missing boundary in multipart.'); }
      let invalid = false;
      parser.on('field',(name,value,info) => { if (info.valueTruncated) invalid = true; fields[name] = value; });
      parser.on('file',(name,stream) => { fields[name] = {}; stream.resume(); });
      parser.on('fieldsLimit',() => { invalid = true; });
      parser.on('filesLimit',() => { invalid = true; });
      parser.on('partsLimit',() => { invalid = true; });
      const aborted = () => parser.destroy(new Error('Form disconnected'));
      request.once('aborted',aborted);
      try {
        await new Promise<void>((resolve,reject) => {
          parser.once('close',resolve); parser.once('error',() => reject(new ApiError(400,'There was an error parsing the body')));
          request.pipe(parser);
        });
      } finally { request.removeListener('aborted',aborted); request.unpipe(parser); }
      if (invalid) throw new ApiError(400,'Form safety limit exceeded.');
    }
    const missing = ['username','password'].filter(name => fields[name] === undefined || fields[name] === '');
    if (missing.length) throw new ApiError(422,missing.map(name => ({ loc: ['body',name],msg: 'Field required',type: 'missing' })));
    // Empty optional form fields receive FastAPI's defaults, not literal errors.
    for (const name of ['grant_type','remember_me','scope','client_id','client_secret']) if (fields[name] === '') delete fields[name];
    request.body = fields;
    return next.handle();
  }
}
