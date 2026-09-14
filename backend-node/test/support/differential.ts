import { removeOwnedTemporary } from '../../scripts/lib/temporary';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { referenceEnvironment, withDisposable } from '../../scripts/lib/disposable';
import { createApplication } from '../../src/main';
import { accessToken, hashPassword } from '../../src/auth/security';
import { docxFixture } from './documents';
import { origin } from './context';

export type HttpInput = { method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'OPTIONS'; path: string; headers?: Record<string,string>; body?: string };
export type HttpOutput = { status: number; headers: Record<string,string>; body: string; diagnostic?: unknown };
export type Pair = { reference: (input: HttpInput) => Promise<HttpOutput>; candidate: (input: HttpInput) => Promise<HttpOutput>; tokens: Record<string,string>; started: number };

function referenceDriver(environment: NodeJS.ProcessEnv) {
  const child = spawn(resolve('../backend/.venv/Scripts/python.exe'),['-u',resolve('test/support/reference-http.py')],
    { cwd: resolve('../backend'),env: { ...environment,PYTHONPATH: resolve('../backend'),PYTHONIOENCODING: 'utf-8' },windowsHide: true,stdio: ['pipe','pipe','pipe'] });
  // Access/application logs are deliberately not forwarded. Fixtures are synthetic,
  // but the driver must never turn an unexpected child error into secret-bearing output.
  child.stderr.resume();
  let pending: { resolve: (response: HttpOutput) => void; reject: (error: Error) => void } | undefined;
  let readyResolve: () => void, readyReject: (error: Error) => void;
  const ready = new Promise<void>((yes,no) => { readyResolve = yes; readyReject = no; });
  const lines = createInterface({ input: child.stdout });
  let diagnostic: unknown;
  lines.on('line',line => {
    if (line.startsWith('{')) {
      try {
        const record = JSON.parse(line) as { exception_type?: string; exception_frames?: { file: string; line: number; function: string }[] };
        if (record.exception_type) diagnostic = { type: record.exception_type,sites: record.exception_frames?.map(frame => ({ file: frame.file.split(/[\\/]/).at(-1),line: frame.line,function: frame.function })) };
      } catch { /* Non-protocol output is suppressed. */ }
    }
    if (line === 'EDUVAULT_REFERENCE_READY') readyResolve();
    if (line.startsWith('EDUVAULT_REFERENCE_RESPONSE ')) {
      const current = pending; pending = undefined;
      try { current?.resolve({ ...JSON.parse(line.slice('EDUVAULT_REFERENCE_RESPONSE '.length)) as HttpOutput,diagnostic }); diagnostic = undefined; }
      catch { current?.reject(new Error('Invalid reference protocol response')); }
    }
  });
  const failed = () => { readyReject(new Error('Reference HTTP driver failed')); pending?.reject(new Error('Reference HTTP driver stopped')); pending = undefined; };
  child.on('error',failed); child.on('exit',failed);
  return {
    request: async (input: HttpInput): Promise<HttpOutput> => {
      await deadline(ready,30000);
      if (pending) throw new Error('Reference driver requests must be serialized');
      return deadline(new Promise<HttpOutput>((yes,no) => { pending = { resolve: yes,reject: no }; child.stdin.write(JSON.stringify(input)+'\n'); }),15000);
    },
    close: async () => {
      child.stdin.end();
      if (child.exitCode === null && child.signalCode === null) {
        await new Promise<void>(done => { const timer = setTimeout(() => child.kill(),5000); child.once('exit',() => { clearTimeout(timer); done(); }); });
      }
      lines.close();
    },
  };
}
function deadline<T>(promise: Promise<T>,milliseconds: number): Promise<T> {
  return new Promise((yes,no) => { const timer = setTimeout(() => no(new Error('HTTP parity driver deadline exceeded')),milliseconds); promise.then(value => { clearTimeout(timer); yes(value); },error => { clearTimeout(timer); no(error); }); });
}

export async function differential(run: (pair: Pair) => Promise<void>): Promise<void> {
  const environment = referenceEnvironment(), saved = { ...process.env }, started = Date.now();
  await withDisposable(environment.DATABASE_URL!,'diffpython',pythonUrl => withDisposable(environment.DATABASE_URL!,'diffnode',async nodeUrl => {
    const privateRoot = await mkdtemp(join(tmpdir(),'eduvault-phase13-differential-'));
    let app: Awaited<ReturnType<typeof createApplication>> | undefined, driver: ReturnType<typeof referenceDriver> | undefined;
    try {
      const secret = randomBytes(40).toString('base64url');
      const common = { ...environment,APP_ENV: 'test',SECRET_KEY: secret,EMAIL_BACKEND: 'disabled',CORS_ORIGINS: JSON.stringify([origin]),
        RATE_LIMIT_ENABLED: 'false',GOOGLE_CLIENT_ID: '',GOOGLE_CLIENT_SECRET: '',AI_PROVIDER: 'disabled',AI_API_KEY: '',APP_TIMEZONE: 'Asia/Ho_Chi_Minh' };
      const pythonEnvironment = { ...common,DATABASE_URL: pythonUrl.replace(/^postgresql:/,'postgresql+psycopg:'),STORAGE_PATH: join(privateRoot,'python'),EMAIL_OUTBOX_PATH: join(privateRoot,'python-mail') };
      const nodeEnvironment = { ...common,DATABASE_URL: nodeUrl,STORAGE_PATH: join(privateRoot,'node'),EMAIL_OUTBOX_PATH: join(privateRoot,'node-mail') };
      const referenceMigration = spawnSync(resolve('../backend/.venv/Scripts/python.exe'),['-m','alembic','upgrade','head'],{ cwd: resolve('../backend'),env: pythonEnvironment,windowsHide: true,encoding: 'utf8',timeout: 60000 });
      if (referenceMigration.status !== 0) throw new Error('Disposable reference migration failed');
      const candidateMigration = spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{ env: nodeEnvironment,windowsHide: true,encoding: 'utf8',timeout: 60000 });
      if (candidateMigration.status !== 0) throw new Error('Disposable candidate migration failed');
      const password = await hashPassword('Historical fixture password'), fixture = await readFile('test/reference/adoption-fixture.sql','utf8');
      const expires = new Date(started+86400000), created = new Date('2026-08-01T02:03:04.123Z');
      const tokens: Record<string,string> = {};
      const actors = [['student',1,'student'],['lecturer',2,'lecturer'],['admin',3,'admin'],['inactive',4,'student'],['removed',5,'student'],['unverified',6,'student']] as const;
      for (const [name,id,role] of actors) tokens[name] = await accessToken(secret,{ id,role },`00000000-0000-4000-8000-${String(id).padStart(12,'0')}`,3600);
      for (const [url,storage] of [[pythonUrl,pythonEnvironment.STORAGE_PATH],[nodeUrl,nodeEnvironment.STORAGE_PATH]]) {
        const database = new Client({ connectionString: url }); await database.connect();
        try {
          await database.query(fixture); await database.query('UPDATE users SET hashed_password=$1',[password]);
          // All generated fixture timestamps and sequence positions are identical.
          const times = await database.query<{ table_name: string; column_name: string }>("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND column_name IN ('created_at','updated_at') AND table_name<>'_prisma_migrations'");
          for (const field of times.rows) {
            if (!/^[a-z_]+$/.test(field.table_name+field.column_name)) throw new Error('Invalid fixture identifier');
            await database.query(`UPDATE "${field.table_name}" SET "${field.column_name}"=$1`,[created]);
          }
          for (const [,id] of actors) await database.query(`INSERT INTO user_sessions(id,user_id,created_at,last_seen_at,expires_at,device_label,auth_method,remember_me)
            VALUES($1,$2,$3,$3,$4,'Historical browser','password',false) ON CONFLICT(id) DO UPDATE SET last_seen_at=$3,expires_at=$4`,[`00000000-0000-4000-8000-${String(id).padStart(12,'0')}`,id,created,expires]);
          const sequences = await database.query<{ table_name: string; column_name: string; sequence_name: string }>("SELECT table_name,column_name,pg_get_serial_sequence(quote_ident(table_schema)||'.'||quote_ident(table_name),column_name) AS sequence_name FROM information_schema.columns WHERE table_schema='public' AND column_default LIKE 'nextval%'");
          for (const sequence of sequences.rows) {
            if (!/^[a-z_]+$/.test(sequence.table_name+sequence.column_name)) throw new Error('Invalid fixture identifier');
            await database.query(`SELECT setval($1::regclass,COALESCE((SELECT max("${sequence.column_name}") FROM "${sequence.table_name}"),1),EXISTS(SELECT 1 FROM "${sequence.table_name}"))`,[sequence.sequence_name]);
          }
          const content = docxFixture('Historical algorithms knowledge');
          await mkdir(join(storage!,'resources/1'),{ recursive: true }); await writeFile(join(storage!,'resources/1/historical-private.docx'),content);
          await writeFile(join(storage!,'resources/1/historical-private.mp4'),Buffer.from('00000018ftypmp42data'));
          await database.query('UPDATE resource_files SET file_size=$1 WHERE id=1',[content.length]);
        } finally { await database.end(); }
      }
      Object.assign(process.env,nodeEnvironment); app = await createApplication(); driver = referenceDriver(pythonEnvironment);
      const api = request(app.getHttpServer());
      await run({ started,tokens,reference: driver.request,candidate: async input => {
        let call = api[input.method.toLowerCase() as 'get'](input.path).set(input.headers ?? {});
        if (input.body !== undefined) call = call.send(Buffer.from(input.body,'base64')).serialize(data => data);
        const response = await call.buffer(true).parse((incoming,done) => { const chunks: Buffer[] = []; incoming.on('data',(chunk: Buffer) => chunks.push(chunk)); incoming.on('end',() => done(null,Buffer.concat(chunks))); incoming.on('error',done); });
        return { status: response.status,headers: response.headers,body: Buffer.from(response.body).toString('base64') };
      } });
    } finally {
      if (driver) await driver.close(); if (app) await app.close();
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env,saved);
      await removeOwnedTemporary(privateRoot,'eduvault-phase13-differential-');
    }
  }));
}

export function comparable(response: HttpOutput, started: number): unknown {
  const content = Buffer.from(response.body,'base64').toString('utf8');
  const json = response.headers['content-type']?.includes('application/json');
  // Non-JSON bodies are compared byte-for-byte, never through lossy UTF-8.
  let body: unknown = response.body;
  if (json) body = JSON.parse(content);
  const normalize = (value: unknown): unknown => {
    if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
      const milliseconds = Date.parse(value);
      // Only wall-clock values generated during this test get a relative marker.
      // Historical instants retain their value to millisecond precision; timezone
      // offsets and meaningful date changes are not erased.
      return milliseconds >= started-2000 && milliseconds <= Date.now()+2000 ? '<during-test>' : new Date(milliseconds).toISOString();
    }
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,normalize(item)]));
    return value;
  };
  const headers = Object.fromEntries(['www-authenticate','cache-control','x-content-type-options','x-frame-options','referrer-policy','permissions-policy','access-control-allow-origin','access-control-allow-credentials','access-control-expose-headers','x-request-id'].map(key => [key,response.headers[key] ?? null]));
  for (const key of ['allow','content-range','accept-ranges','content-disposition',...(!json ? ['content-type','content-length'] : [])]) headers[key] = response.headers[key] ?? null;
  return { status: response.status,headers,body: normalize(body) };
}
