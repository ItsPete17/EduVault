import { removeOwnedTemporary } from '../scripts/lib/temporary';
import 'reflect-metadata';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { referenceEnvironment, withDisposable } from '../scripts/lib/disposable';
import { adoptExisting, dataFingerprint, baselineName } from '../scripts/lib/adoption';
import { Database } from '../src/database/database.module';
import { createApplication } from '../src/main';
import { tokenDigest } from '../src/auth/security';
import { docxFixture } from './support/documents';
import { origin } from './support/context';

test('adopts a populated real Alembic 0009 database without rebuilding, rewriting or losing historical credentials', async () => {
  const environment = referenceEnvironment();
  await withDisposable(environment.DATABASE_URL!,'adoption',async databaseUrl => {
    const privateRoot = await mkdtemp(join(tmpdir(),'eduvault-phase13-adoption-')), saved = { ...process.env };
    let app: Awaited<ReturnType<typeof createApplication>> | undefined;
    const client = new Client({ connectionString: databaseUrl });
    try {
      const secret = randomBytes(40).toString('base64url');
      const fixtureEnvironment = { ...environment,DATABASE_URL: databaseUrl.replace(/^postgresql:/,'postgresql+psycopg:'),APP_ENV: 'test',SECRET_KEY: secret,
        STORAGE_PATH: join(privateRoot,'storage'),EMAIL_BACKEND: 'disabled',PYTHONIOENCODING: 'utf-8' };
      const python = resolve('../backend/.venv/Scripts/python.exe');
      const migration = spawnSync(python,['-m','alembic','upgrade','head'],{ cwd: resolve('../backend'),env: fixtureEnvironment,windowsHide: true,encoding: 'utf8',timeout: 60000 });
      expect(migration.status).toBe(0);
      // Historical helpers produce only synthetic compatibility vectors. Python
      // is confined to reference reconstruction, not Node adoption or startup.
      const vectors = spawnSync(python,['-c',
        "import json; from app.core.security import hash_password, create_access_token; from app.core.identity_security import token_digest; from app.core.enums import UserRole; print(json.dumps({'password':hash_password('Historical fixture password'), 'access':create_access_token(1,UserRole.STUDENT,session_id='00000000-0000-4000-8000-000000000001'), 'refresh':token_digest('historical-refresh-credential','refresh'), 'verify':token_digest('historical-verification-token','verify_email')}))"],
        { cwd: resolve('../backend'),env: fixtureEnvironment,windowsHide: true,encoding: 'utf8',timeout: 60000 });
      expect(vectors.status).toBe(0);
      const credentials = JSON.parse(vectors.stdout) as { password: string; access: string; refresh: string; verify: string };
      await client.connect();
      await client.query(await readFile('test/reference/adoption-fixture.sql','utf8'));
      await client.query('UPDATE users SET hashed_password=$1 WHERE id IN (1,2,3,4,5,6)',[credentials.password]);
      await client.query('UPDATE refresh_credentials SET token_hash=$1',[credentials.refresh]);
      await client.query('UPDATE account_tokens SET token_hash=$1',[credentials.verify]);
      const content = docxFixture('Historical algorithms knowledge');
      const storageFile = join(privateRoot,'storage/resources/1/historical-private.docx');
      await mkdir(resolve(storageFile,'..'),{ recursive: true }); await writeFile(storageFile,content);
      await client.query('UPDATE resource_files SET file_size=$1 WHERE id=1',[content.length]);
      // Set every serial sequence to a realistic historical value once. Adoption
      // must preserve both last_value and is_called, including unused sequences.
      const sequences = await client.query<{ table_name: string; column_name: string; sequence_name: string }>(`SELECT table_name,column_name,pg_get_serial_sequence(quote_ident(table_schema)||'.'||quote_ident(table_name),column_name) AS sequence_name
        FROM information_schema.columns WHERE table_schema='public' AND column_default LIKE 'nextval%'`);
      for (const sequence of sequences.rows) {
        expect(sequence.table_name).toMatch(/^[a-z_]+$/); expect(sequence.column_name).toMatch(/^[a-z_]+$/);
        await client.query(`SELECT setval($1::regclass,COALESCE((SELECT max("${sequence.column_name}") FROM "${sequence.table_name}"),1),EXISTS(SELECT 1 FROM "${sequence.table_name}"))`,[sequence.sequence_name]);
      }
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"); await client.query("SET LOCAL timezone='UTC'");
      const before = await dataFingerprint(client); await client.query('COMMIT');
      expect(before.tables).toHaveLength(31); expect(before.tables.every(table => table.rows > 0)).toBe(true);
      const dry = await adoptExisting(databaseUrl); expect(dry.status).toBe('eligible');
      expect((await client.query("SELECT to_regclass('public._prisma_migrations') AS ledger")).rows[0].ledger).toBeNull();
      await expect(adoptExisting(databaseUrl,{ apply: true,acknowledgeBackup: true,expectedDatabase: 'wrong-target' })).rejects.toThrow('explicit database');
      await client.query("UPDATE alembic_version SET version_num='20260912_0008'");
      await expect(adoptExisting(databaseUrl)).rejects.toThrow('exact historical');
      await client.query("UPDATE alembic_version SET version_num='20260913_0009'");
      const options = { apply: true,acknowledgeBackup: true,expectedDatabase: new URL(databaseUrl).pathname.slice(1) };
      const adopted = await adoptExisting(databaseUrl,options);
      expect(adopted).toMatchObject({ status: 'adopted',application_tables: 30,schema_unchanged: true,data_unchanged: true,physical_relations_unchanged: true });
      expect((await adoptExisting(databaseUrl,options)).status).toBe('already_adopted');
      await client.query('BEGIN'); await client.query("SET LOCAL timezone='UTC'");
      expect(await dataFingerprint(client)).toEqual(before); await client.query('COMMIT');
      const status = spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','status'],{ env: { ...process.env,DATABASE_URL: databaseUrl },windowsHide: true,encoding: 'utf8',timeout: 60000 });
      expect(status.status).toBe(0);
      expect((await client.query('SELECT migration_name FROM _prisma_migrations')).rows).toEqual([{ migration_name: baselineName }]);
      Object.assign(process.env,{ ...fixtureEnvironment,DATABASE_URL: databaseUrl,EMAIL_OUTBOX_PATH: join(privateRoot,'outbox'),CORS_ORIGINS: JSON.stringify([origin]),RATE_LIMIT_ENABLED: 'false',GOOGLE_CLIENT_ID: '',GOOGLE_CLIENT_SECRET: '' });
      app = await createApplication(); const api = request(app.getHttpServer()), database = app.get(Database);
      await api.get('/api/v1/health').expect(200); await api.get('/api/v1/ready').expect(200);
      await api.get('/api/v1/account').auth(credentials.access,{ type: 'bearer' }).expect(200);
      const login = await api.post('/api/v1/auth/login').type('form').send({ username: 'historical.student@example.edu',password: 'Historical fixture password' }).expect(200);
      const refreshed = await api.post('/api/v1/auth/refresh').set('Origin',origin).set('Cookie','eduvault_refresh=historical-refresh-credential').expect(200);
      await api.get('/api/v1/resources/1').auth(refreshed.body.access_token,{ type: 'bearer' }).expect(200);
      const download = await api.get('/api/v1/resources/1/files/1/download').auth(login.body.access_token,{ type: 'bearer' }).buffer(true)
        .parse((response,callback) => { const chunks: Buffer[] = []; response.on('data',(chunk: Buffer) => chunks.push(chunk)); response.on('end',() => callback(null,Buffer.concat(chunks))); response.on('error',callback); }).expect(200);
      expect(Buffer.from(download.body)).toEqual(content);
      expect(await database.download_history.count({ where: { user_id: 1 } })).toBe(3);
      const search = await api.post('/api/v1/assistant/query').auth(login.body.access_token,{ type: 'bearer' }).send({ question: 'Historical algorithms',intent: 'grounded' }).expect(200);
      expect(search.body.sources[0]).toMatchObject({ resource_id: 1,locator: 'Paragraph 1' });
      await api.post('/api/v1/auth/verify-email').send({ token: 'historical-verification-token' }).expect(200);
      expect((await database.users.findUniqueOrThrow({ where: { id: 6 } })).email_verified_at).not.toBeNull();
      expect(credentials.refresh).toBe(tokenDigest('historical-refresh-credential','refresh'));
      expect((await client.query('SELECT resource_title_snapshot FROM download_history WHERE id=1')).rows[0].resource_title_snapshot).toBe('Immutable downloaded title');
      expect((await client.query('SELECT resource_title_snapshot FROM download_history WHERE id=2')).rows[0].resource_title_snapshot).toBeNull();
    } finally {
      if (app) await app.close(); await client.end();
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env,saved);
      await removeOwnedTemporary(privateRoot,'eduvault-phase13-adoption-');
    }
  });
},180000);
