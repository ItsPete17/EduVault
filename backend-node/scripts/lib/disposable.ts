import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { Client } from 'pg';

// Migration-validation tooling only. Never import this module from src/.
// The normal database is used only to locate the PostgreSQL maintenance server.
export function referenceEnvironment(): Record<string, string> {
  // Explicit test settings make normal Node validation self-contained. Retain
  // the old configuration fallback only for migration-development convenience;
  // never require the Python tree when a Node environment is configured.
  const configuredUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  const source = existsSync(resolve('.env')) ? resolve('.env') : resolve('../backend/.env');
  const local = configuredUrl ? {} : existsSync(source) ? parse(readFileSync(source)) : {};
  const databaseUrl = configuredUrl ?? local.TEST_DATABASE_URL ?? local.DATABASE_URL;
  const environment: NodeJS.ProcessEnv = { ...local, ...process.env, ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}) };
  if (!['development', 'test'].includes(environment.APP_ENV ?? 'development')) {
    throw new Error('Disposable validation requires development/test configuration');
  }
  if (!environment.DATABASE_URL) throw new Error('Validation DATABASE_URL or TEST_DATABASE_URL is required');
  return Object.fromEntries(Object.entries(environment).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

export function postgresUrl(value: string): URL {
  const url = new URL(value.replace(/^postgresql\+psycopg:/, 'postgresql:'));
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') throw new Error('PostgreSQL required');
  return url;
}

export async function withDisposable<T>(base: string, purpose: string, run: (url: string) => Promise<T>): Promise<T> {
  if (!/^[a-z]{1,16}$/.test(purpose)) throw new Error('Invalid test purpose');
  const name = `eduvault_phase13_${purpose}_${randomUUID().replaceAll('-', '')}`;
  const target = postgresUrl(base);
  const maintenanceUrl = new URL(target);
  maintenanceUrl.pathname = '/postgres';
  const maintenance = new Client({ connectionString: maintenanceUrl.toString() });
  await maintenance.connect();
  let created = false;
  try {
    // Name is entirely generated above, never a command-line/user SQL identifier.
    await maintenance.query(`CREATE DATABASE "${name}"`);
    created = true;
    target.pathname = `/${name}`;
    console.log(`Created owned disposable ${purpose} database`);
    return await run(target.toString());
  } finally {
    try {
      if (created) {
        await maintenance.query(`DROP DATABASE "${name}"`);
        console.log(`Removed only owned disposable ${purpose} database`);
      }
    } finally { await maintenance.end(); }
  }
}
