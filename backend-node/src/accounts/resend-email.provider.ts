import { Inject, Injectable, Optional } from '@nestjs/common';
import { CreateEmailOptions, CreateEmailResponse, Resend } from 'resend';
import { Configuration } from '../config/settings';

export const RESEND_EMAIL_CLIENT = Symbol('RESEND_EMAIL_CLIENT');

export interface ResendEmailClient {
  emails: {
    send(message: CreateEmailOptions): Promise<CreateEmailResponse>;
  };
}

@Injectable()
export class ResendEmailProvider {
  private readonly client: ResendEmailClient | null;

  constructor(configuration: Configuration, @Optional() @Inject(RESEND_EMAIL_CLIENT) client?: ResendEmailClient) {
    const settings = configuration.value;
    this.client = settings.emailBackend === 'resend' ? (client ?? new Resend(settings.resendApiKey)) : null;
  }

  async send(message: CreateEmailOptions): Promise<void> {
    if (!this.client) throw new Error('Resend email delivery is not configured.');
    const result = await this.client.emails.send(message);
    if (result.error || !result.data?.id) throw new Error('Resend did not accept the email.');
  }
}
