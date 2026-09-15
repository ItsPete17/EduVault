import { removeOwnedTemporary } from '../../scripts/lib/temporary';
import 'reflect-metadata';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import request from 'supertest';
import { Database } from '../../src/database/database.module';
import { createApplication } from '../../src/main';
import { validationEnvironment, withDisposable } from '../../scripts/lib/disposable';

export const origin = 'http://127.0.0.1:5173';
export const passphrase = 'Phase13 disposable account password';
export type Context = { api: ReturnType<typeof request>; database: Database; outbox: string; app: Awaited<ReturnType<typeof createApplication>> };
export async function isolated(run: (context: Context) => Promise<void>, overrides: NodeJS.ProcessEnv = {}): Promise<void> {
  const environment = validationEnvironment();
  await withDisposable(environment.DATABASE_URL!, 'accounts', async databaseUrl => {
    const privateRoot = await mkdtemp(join(tmpdir(), 'eduvault-phase13-accounts-'));
    const saved = { ...process.env };
    let app: Awaited<ReturnType<typeof createApplication>> | undefined;
    try {
      Object.assign(process.env, { DATABASE_URL: databaseUrl, APP_ENV: 'test', SECRET_KEY: randomBytes(40).toString('base64url'),
        STORAGE_PATH: join(privateRoot, 'storage'), EMAIL_OUTBOX_PATH: join(privateRoot, 'mail'), EMAIL_BACKEND: 'development',
        RATE_LIMIT_ENABLED: 'false', CORS_ORIGINS: JSON.stringify([origin]), GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', ...overrides });
      const migration = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env: process.env, encoding: 'utf8', windowsHide: true });
      expect(migration.status).toBe(0);
      app = await createApplication();
      await run({ api: request(app.getHttpServer()), database: app.get(Database), outbox: join(privateRoot, 'mail'), app });
    } finally {
      if (app) await app.close();
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
      Object.assign(process.env, saved);
      await removeOwnedTemporary(privateRoot,'eduvault-phase13-accounts-');
    }
  });
}
export type OutboxMessage = { recipient: string; purpose: string; link: string };
export async function mailMessage(outbox: string, purpose: string): Promise<OutboxMessage> {
  const files = await readdir(outbox);
  for (const file of files) {
    const mail = JSON.parse(await readFile(join(outbox, file), 'utf8')) as OutboxMessage;
    if (mail.purpose === purpose) return mail;
  }
  throw new Error('Expected private test mail');
}
export async function mailToken(outbox: string, purpose: string): Promise<string> {
  const mail = await mailMessage(outbox, purpose);
  return new URLSearchParams(new URL(mail.link).hash.slice(1)).get('token')!;
}
export async function registered(context: Context) {
  const registered = await context.api.post('/api/v1/auth/register').send({ full_name: '  Test   Student  ', email: 'student@example.edu', password: passphrase }).expect(201);
  return registered.body.id as number;
}
export async function login(context: Context, remember = false) {
  return context.api.post('/api/v1/auth/login').set('Origin', origin).type('form').send({ username: 'student@example.edu', password: passphrase, remember_me: String(remember) }).expect(200);
}
export function cookie(response: { headers: Record<string, unknown> }): string {
  const values = response.headers['set-cookie'];
  const first = Array.isArray(values) ? String(values[0]) : String(values);
  return first.split(';')[0]!;
}
