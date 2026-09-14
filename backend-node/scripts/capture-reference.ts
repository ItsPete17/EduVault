import { removeOwnedTemporary } from './lib/temporary';
/** One-time migration development tool. Python is used ONLY to reconstruct the
 * unchanged historical reference, never by the Nest application or Node deploy. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { referenceEnvironment, postgresUrl, withDisposable } from './lib/disposable';
import { schemaSnapshot } from './lib/schema';

async function main() {
  const environment = referenceEnvironment();
  const base = environment.DATABASE_URL!;
  const root = resolve('..');
  const python = resolve(root, 'backend/.venv/Scripts/python.exe');
  const dump = process.env.PG_DUMP ?? 'D:/postgre/bin/pg_dump.exe';
  const privateRoot = mkdtempSync(join(tmpdir(), 'eduvault-phase13-reference-'));
  try {
    await withDisposable(base, 'reference', async databaseUrl => {
      const env = { ...environment, DATABASE_URL: databaseUrl.replace(/^postgresql:/, 'postgresql+psycopg:'),
        APP_ENV: 'test', SECRET_KEY: randomBytes(40).toString('base64url'), STORAGE_PATH: privateRoot,
        EMAIL_BACKEND: 'disabled', PYTHONIOENCODING: 'utf-8' };
      const result = spawnSync(python, ['-m', 'alembic', 'upgrade', 'head'], { cwd: resolve(root, 'backend'), env, encoding: 'utf8', windowsHide: true });
      if (result.status !== 0) throw new Error('Historical Alembic reconstruction failed (output suppressed)');
      console.log('Historical 0001 -> 0009 reconstruction passed');
      const schema = await schemaSnapshot(databaseUrl);
      if (schema.tables.length !== 31) throw new Error('Expected 30 application tables plus historical Alembic metadata');
      mkdirSync('test/reference', { recursive: true });
      writeFileSync('test/reference/schema-0009.json', JSON.stringify(schema, null, 2) + '\n');
      const url = postgresUrl(databaseUrl);
      const dumpEnv = { ...environment, PGHOST: url.hostname, PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) };
      const dumped = spawnSync(dump, ['--schema-only', '--no-owner', '--no-privileges', '--schema=public'], { env: dumpEnv, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
      if (dumped.status !== 0) throw new Error('Reference pg_dump failed (output suppressed)');
      // pg_dump 17+ emits psql-only restrict commands; Prisma executes SQL directly.
      // No schema objects/defaults/constraints are synthesized or discarded here.
      const sql = dumped.stdout.split(/\r?\n/).filter(line => !/^\\(?:un)?restrict\b/.test(line)).join('\n')
        .replace('CREATE SCHEMA public;', 'CREATE SCHEMA IF NOT EXISTS public;')
        + '\n-- Restore the connection search path for the Prisma migration ledger.\nSET search_path = public;\n';
      mkdirSync('prisma/migrations/20260913000000_phase12_baseline', { recursive: true });
      writeFileSync('prisma/migrations/20260913000000_phase12_baseline/migration.sql', sql);
      const pulled = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'pull'], {
        env: { ...environment, DATABASE_URL: databaseUrl }, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
      });
      if (pulled.status !== 0) throw new Error('Prisma introspection failed (output suppressed)');
      console.log('Prisma introspection, raw baseline, and catalog fingerprint captured');
      // Reference-only OpenAPI/test inventory; never served by the Node app.
      const specification = spawnSync(python, ['-c', 'import json; from app.main import app; print(json.dumps(app.openapi()))'], {
        cwd: resolve(root, 'backend'), env, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
      });
      if (specification.status !== 0) throw new Error('Reference OpenAPI capture failed');
      writeFileSync('test/reference/openapi-fastapi.json', JSON.stringify(JSON.parse(specification.stdout), null, 2) + '\n');
    });
  } finally {
    // Exact directory owned by this invocation, not the configured upload directory.
    await removeOwnedTemporary(privateRoot,'eduvault-phase13-reference-');
  }
}
main().catch(() => { console.error('Reference capture failed. Connection strings and child output are suppressed.'); process.exitCode = 1; });
