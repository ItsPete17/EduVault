import { Injectable } from '@nestjs/common';
import { mkdir, open } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Configuration } from '../config/settings';
import { ApiError } from '../common/errors';
import { audit } from '../common/http';

@Injectable()
export class EmailService {
  constructor(private readonly configuration: Configuration) {}
  async deliver(recipient: string, purpose: string, link: string): Promise<void> {
    const settings = this.configuration.value;
    if (settings.emailBackend !== 'development' || !['development', 'test'].includes(settings.appEnv)) throw new ApiError(503, 'Account email delivery is not configured.');
    await mkdir(settings.emailOutboxPath, { recursive: true, mode: 0o700 });
    const file = await open(join(settings.emailOutboxPath, randomUUID().replaceAll('-', '') + '.json'), 'wx', 0o600);
    try { await file.writeFile(JSON.stringify({ recipient, purpose, link }), 'utf8'); }
    finally { await file.close(); }
    audit('mail_delivered');
  }
}
