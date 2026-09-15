import { Injectable } from '@nestjs/common';
import { mkdir, open } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Configuration } from '../config/settings';
import { ApiError } from '../common/errors';
import { audit } from '../common/http';
import { ResendEmailProvider } from './resend-email.provider';

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function duration(minutes: number): string {
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'day' : 'days'}`;
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}`;
  return `${minutes} minutes`;
}

export function passwordResetEmail(link: string, expiresMinutes: number) {
  const action = 'Reset password';
  const subject = 'Reset your EduVault password';
  const explanation = 'Use this secure link to choose a new password for your EduVault account.';
  const ignore = 'If you did not request a password reset, you can safely ignore this email. Your password has not changed.';
  const expiry = `This link expires in ${duration(expiresMinutes)} and can be used only once.`;
  const safeLink = escapeHtml(link);
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f5f7fb;color:#172033;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background:#f5f7fb"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #dfe5ef;border-radius:12px;padding:36px">
<tr><td><div style="font-size:24px;font-weight:700;color:#153e75">EduVault</div>
<h1 style="margin:24px 0 12px;font-size:24px;line-height:1.3">${subject}</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 24px">${explanation}</p>
<p style="margin:0 0 24px"><a href="${safeLink}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">${action}</a></p>
<p style="font-size:14px;line-height:1.6;color:#526076">${expiry}</p>
<p style="font-size:14px;line-height:1.6;color:#526076">If the button does not work, copy this link into your browser:<br><a href="${safeLink}" style="color:#1d4ed8;word-break:break-all">${safeLink}</a></p>
<p style="font-size:14px;line-height:1.6;color:#526076;margin-bottom:0">${ignore}</p></td></tr></table>
</td></tr></table></body></html>`;
  return { subject, html, text: `EduVault\n\n${explanation}\n\n${action}: ${link}\n\n${expiry}\n\n${ignore}` };
}

@Injectable()
export class EmailService {
  constructor(private readonly configuration: Configuration, private readonly resend: ResendEmailProvider) {}
  async deliver(recipient: string, link: string): Promise<void> {
    const settings = this.configuration.value;
    const backend = settings.emailBackend ?? 'disabled';
    const purpose = 'reset_password';
    try {
      if (backend === 'development' && ['development', 'test'].includes(settings.appEnv)) {
        await mkdir(settings.emailOutboxPath, { recursive: true, mode: 0o700 });
        const file = await open(join(settings.emailOutboxPath, randomUUID().replaceAll('-', '') + '.json'), 'wx', 0o600);
        try { await file.writeFile(JSON.stringify({ recipient, purpose, link }), 'utf8'); }
        finally { await file.close(); }
      } else if (backend === 'resend') {
        await this.resend.send({ from: settings.emailFrom, to: [recipient], ...passwordResetEmail(link, settings.resetTokenMinutes) });
      } else {
        throw new Error('Account email delivery is not configured.');
      }
      audit('mail_delivered', { backend, purpose });
    } catch {
      audit('mail_failed', { backend, purpose });
      throw new ApiError(503, 'Account email delivery is temporarily unavailable.');
    }
  }
}
