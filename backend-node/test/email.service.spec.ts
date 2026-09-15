import { CreateEmailOptions, CreateEmailResponse } from 'resend';
import { EmailService } from '../src/accounts/email.service';
import { ResendEmailClient, ResendEmailProvider } from '../src/accounts/resend-email.provider';
import { ApiError } from '../src/common/errors';
import * as http from '../src/common/http';
import { Configuration, parseSettings } from '../src/config/settings';

function resendConfiguration(): Configuration {
  return { value: parseSettings({ APP_ENV: 'test', EMAIL_BACKEND: 'resend', RESEND_API_KEY: 're_private_test_key',
    EMAIL_FROM: 'EduVault <no-reply@example.edu>', FRONTEND_URL: 'http://127.0.0.1:5173' }) } as unknown as Configuration;
}

function serviceWith(send: (message: CreateEmailOptions) => Promise<CreateEmailResponse>) {
  const configuration = resendConfiguration();
  const client: ResendEmailClient = { emails: { send } };
  return { service: new EmailService(configuration, new ResendEmailProvider(configuration, client)), configuration };
}

describe('transactional email delivery', () => {
  test('sends password reset mail through Resend with the configured envelope and safe content', async () => {
    const link = 'http://127.0.0.1:5173/reset-password#token=reset-secret';
    const send = jest.fn(async (_message: CreateEmailOptions) => ({ data: { id: 'email_accepted' }, error: null } as CreateEmailResponse));
    const { service } = serviceWith(send);
    await service.deliver('student@example.edu', link);
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0]![0];
    expect(message.from).toBe('EduVault <no-reply@example.edu>');
    expect(message.to).toEqual(['student@example.edu']);
    expect(message.subject).toBe('Reset your EduVault password');
    expect(message.html).toContain('EduVault');
    expect(message.html).toContain('Reset password');
    expect(message.html).toContain(link);
    expect(message.text).toContain(link);
    expect(message.text).not.toContain('A new disposable password');
  });

  test('maps returned Resend errors to a generic failure without logging secrets', async () => {
    const apiKey = 're_private_test_key';
    const token = 'token-that-must-not-be-logged';
    const send = jest.fn(async (_message: CreateEmailOptions) => ({ data: null,
      error: { name: 'validation_error', message: `provider failure ${apiKey}`, statusCode: 422 } } as CreateEmailResponse));
    const audit = jest.spyOn(http, 'audit').mockImplementation(() => undefined);
    try {
      const { service } = serviceWith(send);
      let caught: unknown;
      try { await service.deliver('student@example.edu', `http://127.0.0.1:5173/reset-password#token=${token}`); }
      catch (error) { caught = error; }
      expect(caught).toBeInstanceOf(ApiError);
      expect((caught as ApiError).getResponse()).toEqual({ detail: 'Account email delivery is temporarily unavailable.' });
      const logged = JSON.stringify(audit.mock.calls);
      expect(logged).toContain('mail_failed');
      expect(logged).not.toContain(apiKey);
      expect(logged).not.toContain(token);
      expect(logged).not.toContain('student@example.edu');
    } finally { audit.mockRestore(); }
  });

  test('maps thrown provider failures to the same generic error', async () => {
    const send = jest.fn(async (_message: CreateEmailOptions): Promise<CreateEmailResponse> => { throw new Error('private provider response'); });
    const audit = jest.spyOn(http, 'audit').mockImplementation(() => undefined);
    try {
      const { service } = serviceWith(send);
      await expect(service.deliver('student@example.edu', 'http://127.0.0.1:5173/reset-password#token=private'))
        .rejects.toMatchObject({ response: { detail: 'Account email delivery is temporarily unavailable.' } });
    } finally { audit.mockRestore(); }
  });
});
