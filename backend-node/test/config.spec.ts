import { parseSettings } from '../src/config/settings';
import { canonicalDefinition } from '../scripts/lib/schema';
import { validationEnvironment } from '../scripts/lib/disposable';
import fs = require('node:fs');

describe('runtime configuration', () => {
  test('Node-only disposable validation honors a private-file test URL and explicit process overrides', () => {
    const saved = process.env;
    process.env = { ...saved,APP_ENV: 'test' };
    delete process.env.DATABASE_URL; delete process.env.TEST_DATABASE_URL;
    const exists = jest.spyOn(fs,'existsSync').mockReturnValue(true);
    const read = jest.spyOn(fs,'readFileSync').mockReturnValue('DATABASE_URL=postgresql://localhost/normal\nTEST_DATABASE_URL=postgresql://localhost/dedicated');
    try {
      expect(validationEnvironment().DATABASE_URL).toBe('postgresql://localhost/dedicated');
      process.env.DATABASE_URL = 'postgresql://localhost/explicit';
      expect(validationEnvironment().DATABASE_URL).toBe('postgresql://localhost/explicit');
      process.env.TEST_DATABASE_URL = 'postgresql://localhost/test-override';
      expect(validationEnvironment().DATABASE_URL).toBe('postgresql://localhost/test-override');
      expect(read).toHaveBeenCalledTimes(1);
    } finally { read.mockRestore(); exists.mockRestore(); process.env = saved; }
  });
  test('retains convenient development defaults', () => {
    const settings = parseSettings({});
    expect(settings.emailBackend).toBe('development');
    expect(settings.resendApiKey).toBe('');
    expect(settings.emailFrom).toBe('');
    expect(settings.frontendUrl).toBe('http://127.0.0.1:5173');
    expect(settings.corsOrigins).toEqual(['http://127.0.0.1:5173']);
    expect(settings.apiV1Prefix).toBe('/api/v1');
    expect(settings.accessTokenExpireMinutes).toBe(15);
  });
  test.each([
    { CORS_ORIGINS: '["*"]' }, { CORS_ORIGINS: 'invalid' }, { CORS_ORIGINS: '[]' },
    { CORS_ORIGINS: '["https://example.edu/private"]' }, { CORS_ORIGINS: '["https://user:secret@example.edu"]' },
    { DATABASE_URL: 'mysql://private:secret@localhost/db' }, { DATABASE_URL: 'postgresql+psycopg://host/db' },
    { STORAGE_PATH: '.' }, { EMAIL_OUTBOX_PATH: '.' }, { APP_TIMEZONE: 'Invalid/Timezone' },
    { APP_ENV: 'production' }, { APP_ENV: 'production', SECRET_KEY: 'a'.repeat(40), APP_TIMEZONE: 'UTC', EMAIL_BACKEND: 'development' },
    { GOOGLE_CLIENT_ID: 'configured-alone' }, { ACCESS_TOKEN_EXPIRE_MINUTES: '61' },
  ])('rejects invalid configuration without values: %p', environment => {
    expect(() => parseSettings(environment)).toThrow('Invalid configuration');
    try { parseSettings(environment); } catch (error) { expect(String(error)).not.toContain('private:secret'); }
  });
  test('production must be explicit and disables development email', () => {
    expect(parseSettings({ APP_ENV: 'production', SECRET_KEY: 'a'.repeat(40), APP_TIMEZONE: 'Asia/Bangkok' }).emailBackend).toBe('disabled');
  });
  test('Resend validates credentials, sender and an explicit production frontend URL', () => {
    const production = { APP_ENV: 'production', SECRET_KEY: 'a'.repeat(40), APP_TIMEZONE: 'Asia/Bangkok', EMAIL_BACKEND: 'resend' };
    expect(() => parseSettings(production)).toThrow('RESEND_API_KEY');
    expect(() => parseSettings({ ...production, RESEND_API_KEY: 're_test_secret' })).toThrow('EMAIL_FROM');
    expect(() => parseSettings({ ...production, RESEND_API_KEY: 're_test_secret', EMAIL_FROM: 'not-an-address' })).toThrow('EMAIL_FROM');
    expect(() => parseSettings({ ...production, RESEND_API_KEY: 're_test_secret', EMAIL_FROM: 'EduVault <no-reply@example.edu>' })).toThrow('FRONTEND_URL');
    expect(() => parseSettings({ ...production, RESEND_API_KEY: 're_test_secret', EMAIL_FROM: 'EduVault <no-reply@example.edu>', FRONTEND_URL: 'localhost:5173' })).toThrow('FRONTEND_URL');
    expect(parseSettings({ ...production, RESEND_API_KEY: 're_test_secret', EMAIL_FROM: 'EduVault <no-reply@example.edu>', FRONTEND_URL: 'https://learn.example.edu' }).emailBackend).toBe('resend');
  });
  test('normalizes exact origins and booleans', () => {
    const settings = parseSettings({ CORS_ORIGINS: '[" https://example.edu/ ","https://example.edu"]', RATE_LIMIT_ENABLED: 'false' });
    expect(settings.corsOrigins).toEqual(['https://example.edu']);
    expect(settings.rateLimitEnabled).toBe(false);
  });
});
describe('schema comparison normalization', () => {
  test('only normalizes the lossless PostgreSQL dump string-array cast', () => {
    expect(canonicalDefinition("CHECK (status::text = ANY (ARRAY['pending'::character varying::text, 'ready'::character varying::text]))"))
      .toBe("CHECK (status::text = ANY (ARRAY['pending'::character varying, 'ready'::character varying]::text[]))");
  });
  test.each(["CHECK (x > 0)", "CHECK (status = 'private')", "ARRAY[1::integer]::text[]", "ARRAY['x'::varchar(20)]::text[]"])(
    'does not broadly erase SQL differences: %s', expression => expect(canonicalDefinition(expression)).toBe(expression));
});
