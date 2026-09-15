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
import { assertSchemaEqual, schemaSnapshot, SchemaSnapshot } from '../scripts/lib/schema';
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
      await api.post('/api/v1/auth/verify-email').send({ token: 'historical-verification-token' }).expect(404);
      expect((await database.users.findUniqueOrThrow({ where: { id: 6 } })).email_verified_at).toBeNull();
      await api.post('/api/v1/auth/login').type('form').send({ username: 'unverified@example.edu',password: 'Historical fixture password' }).expect(200);
      expect(await database.account_tokens.count({ where: { user_id: 6,purpose: 'verify_email' } })).toBe(1);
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

test('accepts a real dropped-column tombstone while preserving logical schema, rows, sequences and relations', async () => {
  const environment = referenceEnvironment();
  await withDisposable(environment.DATABASE_URL!,'tombstone',async databaseUrl => {
    const python = resolve('../backend/.venv/Scripts/python.exe');
    const fixtureEnvironment = { ...environment,DATABASE_URL: databaseUrl.replace(/^postgresql:/,'postgresql+psycopg:'),APP_ENV: 'test',
      SECRET_KEY: randomBytes(40).toString('base64url'),EMAIL_BACKEND: 'disabled',PYTHONIOENCODING: 'utf-8' };
    const migrate = (target: string) => spawnSync(python,['-m','alembic','upgrade',target],{
      cwd: resolve('../backend'),env: fixtureEnvironment,windowsHide: true,encoding: 'utf8',timeout: 60000 });
    expect(migrate('20260818_0002').status).toBe(0);
    const setup = new Client({ connectionString: databaseUrl }); await setup.connect();
    await setup.query('ALTER TABLE download_history ADD COLUMN phase13_removed_legacy integer');
    await setup.end();
    expect(migrate('head').status).toBe(0);
    const client = new Client({ connectionString: databaseUrl }); await client.connect();
    try {
      await client.query('ALTER TABLE download_history DROP COLUMN phase13_removed_legacy');
      const attributes = (await client.query<{ attnum: number; attname: string; attisdropped: boolean }>(`SELECT attnum,attname,attisdropped
        FROM pg_attribute WHERE attrelid='public.download_history'::regclass AND attnum BETWEEN 3 AND 8 ORDER BY attnum`)).rows;
      expect(attributes.map(row => [row.attnum,row.attisdropped ? '<dropped>' : row.attname])).toEqual([
        [3,'resource_id'],[4,'downloaded_at'],[5,'<dropped>'],[6,'resource_file_id'],[7,'resource_title_snapshot'],[8,'category_name_snapshot'],
      ]);
      const logicalColumns = (await schemaSnapshot(databaseUrl)).columns.filter(row => row.table_name === 'download_history');
      expect(logicalColumns.map(row => [row.ordinal,row.column_name]).slice(2,8)).toEqual([
        [3,'resource_id'],[4,'downloaded_at'],[5,'resource_file_id'],[6,'resource_title_snapshot'],[7,'category_name_snapshot'],[8,'subject_name_snapshot'],
      ]);
      const physicalColumnsBefore = (await client.query(`SELECT attnum,attname,attisdropped FROM pg_attribute
        WHERE attrelid='public.download_history'::regclass AND attnum>0 ORDER BY attnum`)).rows;
      await client.query(await readFile('test/reference/adoption-fixture.sql','utf8'));
      await client.query("SELECT setval('download_history_id_seq',73,true)");
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const before = await dataFingerprint(client); await client.query('COMMIT');
      expect((await adoptExisting(databaseUrl)).status).toBe('eligible');
      const options = { apply: true,acknowledgeBackup: true,expectedDatabase: new URL(databaseUrl).pathname.slice(1) };
      expect(await adoptExisting(databaseUrl,options)).toMatchObject({ status: 'adopted',schema_unchanged: true,data_unchanged: true,physical_relations_unchanged: true });
      expect((await adoptExisting(databaseUrl,options)).status).toBe('already_adopted');
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      expect(await dataFingerprint(client)).toEqual(before); await client.query('COMMIT');
      expect((await client.query("SELECT last_value::text,is_called FROM download_history_id_seq")).rows[0]).toEqual({ last_value: '73',is_called: true });
      const afterAttributes = (await client.query(`SELECT attnum,attname,attisdropped FROM pg_attribute
        WHERE attrelid='public.download_history'::regclass AND attnum>0 ORDER BY attnum`)).rows;
      expect(afterAttributes).toEqual(physicalColumnsBefore);
      expect(afterAttributes.some(row => row.attnum === 5 && row.attisdropped)).toBe(true);
    } finally { await client.end(); }
  });
},180000);

test('tombstone normalization still rejects missing, extra, reordered and semantically changed live schema', async () => {
  const environment = referenceEnvironment();
  await withDisposable(environment.DATABASE_URL!,'drift',async databaseUrl => {
    const deployed = spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{
      env: { ...process.env,DATABASE_URL: databaseUrl },windowsHide: true,encoding: 'utf8',timeout: 60000 });
    expect(deployed.status).toBe(0);
    const client = new Client({ connectionString: databaseUrl }); await client.connect();
    // This fixture exercises the existing-0009 adoption path. Fresh Prisma
    // deployment creates the historical metadata table but correctly leaves it
    // empty, so mark this owned synthetic database as the 0009 lineage.
    await client.query("INSERT INTO alembic_version(version_num) VALUES ('20260913_0009')");
    const error = jest.spyOn(console,'error').mockImplementation(() => {});
    const rejectAndRestore = async (change: string,restore: string,catalog: string) => {
      await client.query(change);
      await expect(adoptExisting(databaseUrl)).rejects.toThrow('Schema drift in: '+catalog);
      await client.query(restore);
      expect((await adoptExisting(databaseUrl)).status).toBe('already_adopted');
    };
    try {
      await rejectAndRestore('ALTER TABLE download_history ADD COLUMN unexpected_live integer','ALTER TABLE download_history DROP COLUMN unexpected_live','columns');
      await rejectAndRestore('ALTER TABLE download_history ALTER COLUMN resource_title_snapshot TYPE varchar(221)','ALTER TABLE download_history ALTER COLUMN resource_title_snapshot TYPE varchar(220)','columns');
      await rejectAndRestore('ALTER TABLE download_history ALTER COLUMN resource_file_id SET NOT NULL','ALTER TABLE download_history ALTER COLUMN resource_file_id DROP NOT NULL','columns');
      await rejectAndRestore('ALTER TABLE download_history ALTER COLUMN resource_file_id SET DEFAULT 0','ALTER TABLE download_history ALTER COLUMN resource_file_id DROP DEFAULT','columns');
      await rejectAndRestore('ALTER TABLE download_history DROP CONSTRAINT fk_download_history_resource_file_id_resource_files',
        'ALTER TABLE download_history ADD CONSTRAINT fk_download_history_resource_file_id_resource_files FOREIGN KEY (resource_file_id) REFERENCES resource_files(id) ON DELETE SET NULL','constraints');
      await rejectAndRestore('DROP INDEX ix_download_history_resource_file_id','CREATE INDEX ix_download_history_resource_file_id ON download_history USING btree (resource_file_id)','indexes');

      const expected = JSON.parse(await readFile('test/reference/schema-0009.json','utf8')) as SchemaSnapshot;
      // JSON clone stays in Jest's VM realm; structuredClone creates cross-realm
      // records that node:util deliberately does not consider deeply identical.
      const reordered = JSON.parse(JSON.stringify(expected)) as SchemaSnapshot, columns = reordered.columns;
      const left = columns.findIndex(row => row.table_name === 'download_history' && row.column_name === 'resource_file_id');
      const right = columns.findIndex(row => row.table_name === 'download_history' && row.column_name === 'resource_title_snapshot');
      const first = columns[left]!, second = columns[right]!;
      columns[left] = { ...second,ordinal: first.ordinal }; columns[right] = { ...first,ordinal: second.ordinal };
      expect(() => assertSchemaEqual(expected,reordered)).toThrow('Schema drift in: columns');

      await client.query('ALTER TABLE download_history DROP COLUMN file_size_snapshot');
      await expect(adoptExisting(databaseUrl)).rejects.toThrow('Schema drift in: columns');
      expect((await schemaSnapshot(databaseUrl)).columns.some(row => row.table_name === 'download_history' && row.column_name === 'file_size_snapshot')).toBe(false);
    } finally { error.mockRestore(); await client.end(); }
  });
},180000);
