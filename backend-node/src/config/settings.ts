import { Injectable, Global, Module } from '@nestjs/common';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';
import { validatedEmail } from '../common/email';

const integer = (fallback: number, minimum: number, maximum: number) => z.coerce.number().int().min(minimum).max(maximum).default(fallback);
const boolean = z.preprocess(value => typeof value === 'string' ? ({ true: true, false: false, '1': true, '0': false }[value.toLowerCase()]) : value, z.boolean());
const schema = z.object({
  appName: z.string().default('EduVault API'),
  appEnv: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  apiV1Prefix: z.string().regex(/^\/[A-Za-z0-9/_-]+$/).default('/api/v1'),
  databaseUrl: z.string().default('postgresql://eduvault:eduvault@localhost:5432/eduvault'),
  secretKey: z.string().default('development-only-change-me'),
  accessTokenExpireMinutes: integer(15, 1, 60), sessionHours: integer(8, 1, 24),
  rememberedSessionDays: integer(30, 1, 90), resetTokenMinutes: integer(30, 5, 120),
  accountRateLimitRequests: integer(10, 1, 100), accountRateLimitWindowSeconds: integer(300, 1, 3600),
  emailBackend: z.enum(['development', 'resend', 'disabled']).optional(),
  emailOutboxPath: z.string().default('private-mail'), frontendUrl: z.string().default('http://127.0.0.1:5173'),
  resendApiKey: z.string().max(512).default(''), emailFrom: z.string().max(512).default(''),
  googleClientId: z.string().default(''), googleClientSecret: z.string().default(''),
  googleRedirectUri: z.string().default('http://127.0.0.1:8000/api/v1/auth/google/callback'),
  corsOrigins: z.array(z.string()).min(1).default(['http://127.0.0.1:5173']),
  storagePath: z.string().default('storage'), maxUploadSizeMb: integer(100, 1, 1024),
  rateLimitEnabled: boolean.default(true), authRateLimitRequests: integer(10, 1, 1000), authRateLimitWindowSeconds: integer(60, 1, 3600),
  uploadRateLimitRequests: integer(30, 1, 1000), uploadRateLimitWindowSeconds: integer(60, 1, 3600),
  logLevel: z.enum(['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL']).default('INFO'),
  appTimezone: z.string().default('Asia/Ho_Chi_Minh'),
  joinRateLimitRequests: integer(10, 1, 1000), questionRateLimitRequests: integer(20, 1, 1000), courseRateLimitWindowSeconds: integer(60, 1, 3600),
  mediaCookieSeconds: integer(300, 60, 600), knowledgeMaxFileMb: integer(10, 1, 25), knowledgeMaxPages: integer(150, 1, 500),
  knowledgeMaxChars: integer(200000, 1000, 500000), knowledgeMaxChunks: integer(200, 1, 500), knowledgeChunkChars: integer(1600, 400, 3000),
  knowledgeTimeoutSeconds: integer(15, 1, 30), knowledgeWorkerMemoryMb: integer(256, 128, 512),
  aiProvider: z.enum(['disabled', 'openai']).default('disabled'), aiModel: z.string().default(''), aiApiKey: z.string().default(''),
  aiRequestTimeoutSeconds: integer(25, 1, 60), aiMaxOutputTokens: integer(1000, 100, 4000), aiMaxContextChars: integer(12000, 1000, 30000),
  aiTopKResourceChunks: integer(6, 1, 12), aiRateLimitRequests: integer(10, 1, 100), aiRateLimitWindowSeconds: integer(300, 1, 3600),
  port: integer(8000, 1, 65535), host: z.string().default('127.0.0.1'),
});
export type Settings = z.infer<typeof schema>;

export class ConfigurationError extends Error {
  constructor(field: string) { super(`Invalid configuration: ${field}`); }
}
function origin(value: string, field: string): string {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) throw new Error();
    return url.origin;
  } catch { throw new ConfigurationError(field); }
}

export function parseSettings(environment: NodeJS.ProcessEnv): Settings {
  const values: Record<string, unknown> = {};
  for (const key of Object.keys(schema.shape)) {
    const envKey = key.replace(/[A-Z]/g, letter => `_${letter}`).toUpperCase();
    values[key] = environment[envKey];
  }
  values.apiV1Prefix = environment.API_V1_PREFIX;
  if (values.corsOrigins !== undefined) {
    try { values.corsOrigins = JSON.parse(String(values.corsOrigins)); }
    catch { throw new ConfigurationError('CORS_ORIGINS'); }
  }
  if (typeof values.appEnv === 'string') values.appEnv = values.appEnv.trim().toLowerCase();
  if (typeof values.logLevel === 'string') values.logLevel = values.logLevel.trim().toUpperCase();
  const parsed = schema.safeParse(values);
  if (!parsed.success) throw new ConfigurationError(parsed.error.issues.map(issue => String(issue.path[0])).join(', '));
  const settings = parsed.data;
  const production = ['staging', 'production'].includes(settings.appEnv);
  settings.emailBackend ??= production ? 'disabled' : 'development';
  if (production && settings.emailBackend === 'development') throw new ConfigurationError('EMAIL_BACKEND: development delivery is forbidden');
  settings.resendApiKey = settings.resendApiKey.trim();
  settings.emailFrom = settings.emailFrom.trim();
  if (settings.emailBackend === 'resend') {
    if (!settings.resendApiKey) throw new ConfigurationError('RESEND_API_KEY');
    if (!settings.emailFrom) throw new ConfigurationError('EMAIL_FROM');
    try { validatedEmail(settings.emailFrom); }
    catch { throw new ConfigurationError('EMAIL_FROM'); }
    if (production && !environment.FRONTEND_URL?.trim()) throw new ConfigurationError('FRONTEND_URL: explicitly required for Resend delivery');
  }
  if (production && !environment.APP_TIMEZONE) throw new ConfigurationError('APP_TIMEZONE: explicitly required');
  try { new Intl.DateTimeFormat('en', { timeZone: settings.appTimezone }).format(); }
  catch { throw new ConfigurationError('APP_TIMEZONE'); }
  try {
    const url = new URL(settings.databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) throw new Error();
  } catch { throw new ConfigurationError('DATABASE_URL: use a PostgreSQL Node URL, without the Python +psycopg suffix'); }
  for (const key of ['storagePath', 'emailOutboxPath'] as const) {
    if (!settings[key].trim() || settings[key].trim() === '.' || resolve(settings[key]) === resolve('.')) throw new ConfigurationError(key);
    settings[key] = resolve(settings[key]);
  }
  if (production && (settings.secretKey.length < 32 || ['development-only-change-me', 'replace-with-a-long-random-value', 'change-me'].includes(settings.secretKey.toLowerCase()))) throw new ConfigurationError('SECRET_KEY');
  settings.frontendUrl = origin(settings.frontendUrl, 'FRONTEND_URL');
  settings.corsOrigins = [...new Set(settings.corsOrigins.map(value => origin(value.trim(), 'CORS_ORIGINS')))];
  if (Boolean(settings.googleClientId) !== Boolean(settings.googleClientSecret)) throw new ConfigurationError('GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET');
  if (settings.googleClientId) {
    try {
      const callback = new URL(settings.googleRedirectUri);
      if (!['http:', 'https:'].includes(callback.protocol) || callback.username || callback.password || callback.search || callback.hash || callback.pathname !== settings.apiV1Prefix + '/auth/google/callback') throw new Error();
      if (production && (callback.protocol !== 'https:' || !settings.frontendUrl.startsWith('https://'))) throw new Error();
    } catch { throw new ConfigurationError('GOOGLE_REDIRECT_URI'); }
  }
  return settings;
}

@Injectable()
export class Configuration {
  readonly value: Settings;
  constructor() { loadDotenv({ quiet: true }); this.value = parseSettings(process.env); }
  get secureCookies(): boolean { return ['staging', 'production'].includes(this.value.appEnv); }
}
@Global()
@Module({ providers: [Configuration], exports: [Configuration] })
export class ConfigurationModule {}
