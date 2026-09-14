import { removeOwnedTemporary } from './lib/temporary';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from 'dotenv';
import { OpenAPIObject } from '@nestjs/swagger';
import { withDisposable } from './lib/disposable';
import { assertSchemaEqual, schemaSnapshot, SchemaSnapshot } from './lib/schema';
import { validateOpenApi } from './lib/openapi';
import { measure } from './lib/benchmark';
import { pdfFixture } from '../test/support/documents';
import { safeException } from '../src/common/http';

class ReleaseFailure extends Error {}
let phase = 'configuration';
function runNode(label: string,args: string[],environment: NodeJS.ProcessEnv,input?: string,visible = false): string {
  const result = spawnSync(process.execPath,args,{ env: environment,input,encoding: 'utf8',windowsHide: true,timeout: visible ? 600000 : 60000,
    stdio: visible ? 'inherit' : 'pipe' });
  if (result.status !== 0) throw new ReleaseFailure(label+' failed; child secrets and exception details suppressed.');
  console.log('PASS: '+label); return result.stdout ?? '';
}

async function main() {
  config({ quiet: true });
  const environment = { ...process.env }, database = environment.TEST_DATABASE_URL ?? environment.DATABASE_URL;
  if (!database || !['development','test'].includes(environment.APP_ENV ?? 'development')) throw new ReleaseFailure('Configure a development/test PostgreSQL DATABASE_URL or TEST_DATABASE_URL before validation.');
  if (!environment.npm_execpath) throw new ReleaseFailure('Run this validator through npm run validate:release.');
  const npm = environment.npm_execpath;
  const testing = { ...environment,APP_ENV: 'test',TEST_DATABASE_URL: database };
  runNode('dependency tree',[npm,'ls','--all','--omit=dev'],testing);
  runNode('strict lint',[npm,'run','lint'],testing,undefined,true);
  runNode('TypeScript checks',[npm,'run','typecheck'],testing,undefined,true);
  runNode('compiled Nest build',[npm,'run','build'],testing);
  runNode('Prisma schema validation',['node_modules/prisma/build/index.js','validate'],testing);
  runNode('Node-only regression suite',[npm,'test','--','--silent'],testing,undefined,true);
  const expected = JSON.parse(await readFile('test/reference/schema-0009.json','utf8')) as SchemaSnapshot;
  const saved = { ...process.env };
  await withDisposable(database,'release',async url => {
    const root = await mkdtemp(join(tmpdir(),'eduvault-phase13-release-'));
    let app: Awaited<ReturnType<typeof import('../src/main')['createApplication']>> | undefined;
    try {
      const origin = 'http://127.0.0.1:5173', password = 'Release '+randomBytes(24).toString('base64url');
      const isolated = { ...testing,DATABASE_URL: url,TEST_DATABASE_URL: url,SECRET_KEY: randomBytes(40).toString('base64url'),STORAGE_PATH: join(root,'storage'),
        EMAIL_OUTBOX_PATH: join(root,'mail'),EMAIL_BACKEND: 'development',APP_TIMEZONE: 'Asia/Ho_Chi_Minh',CORS_ORIGINS: JSON.stringify([origin]),
        GOOGLE_CLIENT_ID: '',GOOGLE_CLIENT_SECRET: '',AI_PROVIDER: 'disabled',AI_API_KEY: '',RATE_LIMIT_ENABLED: 'false' };
      runNode('fresh Prisma deployment',['node_modules/prisma/build/index.js','migrate','deploy'],isolated);
      runNode('fresh migration status',['node_modules/prisma/build/index.js','migrate','status'],isolated);
      assertSchemaEqual(expected,await schemaSnapshot(url)); console.log('PASS: complete database catalog comparison');
      const seed = () => JSON.parse(runNode('catalog seed',['dist/cli/main.js','seed-catalog'],isolated)) as { categories: number; subjects: number };
      assert.deepEqual(seed(),{ categories: 5,subjects: 5 }); assert.deepEqual(seed(),{ categories: 0,subjects: 0 });
      for (const role of ['admin','lecturer']) runNode('CLI '+role+' bootstrap',['dist/cli/main.js','create-'+role,'--full-name','Release '+role,'--email',role+'@release.example.edu','--password-stdin'],isolated,password+'\n'+password+'\n');
      Object.assign(process.env,isolated);
      // Load compiled Nest code: tsx is for this validation script only and must
      // not replace the decorator-metadata-emitting application build.
      phase = 'compiled application startup';
      const compiled = require('../dist/main.js') as typeof import('../src/main');
      app = await compiled.createApplication(); await app.listen(0,'127.0.0.1');
      const address = app.getHttpServer().address() as { port: number }, base = 'http://127.0.0.1:'+address.port;
      const request = async (label: string,path: string,status: number,options: RequestInit = {}) => {
        phase = label;
        const response = await fetch(base+path,{ ...options,redirect: 'manual',signal: AbortSignal.timeout(30000) });
        if (response.status !== status) { await response.body?.cancel(); throw new ReleaseFailure(label+' returned an unexpected HTTP status.'); }
        assert.ok(response.headers.get('x-request-id')); return response;
      };
      const json = async <T>(label: string,path: string,status: number,options: RequestInit = {}) => (await request(label,path,status,options)).json() as Promise<T>;
      const post = (value: unknown,token?: string): RequestInit => ({ method: 'POST',headers: { 'Content-Type': 'application/json',...(token ? { Authorization: 'Bearer '+token } : {}) },body: JSON.stringify(value) });
      const auth = (token: string): RequestInit => ({ headers: { Authorization: 'Bearer '+token } });
      await json('liveness','/api/v1/health',200); await json('readiness','/api/v1/ready',200);
      const document = await json<OpenAPIObject>('OpenAPI','/openapi.json',200); validateOpenApi(document); assert.equal(Object.keys(document.paths).length,96);
      await (await request('Swagger','/docs/',200)).text(); await (await request('ReDoc','/redoc',200)).text();
      const login = async (email: string) => {
        const result = await json<{ access_token: string }>('login','/api/v1/auth/login',200,{ method: 'POST',headers: { 'Content-Type': 'application/x-www-form-urlencoded',Origin: origin },body: new URLSearchParams({ username: email,password }) });
        return result.access_token;
      };
      const admin = await login('admin@release.example.edu'), lecturer = await login('lecturer@release.example.edu');
      const registered = await json<{ role: string; email_verified_at: null }>('Student registration','/api/v1/auth/register',201,post({ full_name: 'Release Student',email: 'student@release.example.edu',password }));
      assert.equal(registered.role,'student'); assert.equal(registered.email_verified_at,null);
      const mails = await readdir(join(root,'mail')); assert.equal(mails.length,1);
      const mail = JSON.parse(await readFile(join(root,'mail',mails[0]!),'utf8')) as { link: string; purpose: string }; assert.equal(mail.purpose,'verify_email');
      const token = new URLSearchParams(new URL(mail.link).hash.slice(1)).get('token'); assert.ok(token);
      await json('email verification','/api/v1/auth/verify-email',200,post({ token }));
      const student = await login('student@release.example.edu');
      const resource = await json<{ id: number; status: string }>('resource creation','/api/v1/resources',201,post({ title: 'Release validation material',description: 'A complete private-file review and learning lifecycle.',category_id: 1,subject_id: 1 },lecturer));
      assert.equal(resource.status,'pending'); const resourcePath = '/api/v1/resources/'+resource.id;
      await json('pending privacy',resourcePath,404,auth(student));
      const pdf = pdfFixture('Release validation PDF'), upload = new FormData(); upload.set('file',new Blob([new Uint8Array(pdf)],{ type: 'application/pdf' }),'release.pdf');
      const file = await json<{ id: number }>('private upload',resourcePath+'/files',201,{ method: 'POST',...auth(lecturer),body: upload });
      const reviewed = await json<{ decision: string }>('admin approval',resourcePath+'/review',200,post({ decision: 'approved' },admin)); assert.equal(reviewed.decision,'approved');
      const preview = await request('authenticated PDF preview',resourcePath+'/files/'+file.id+'/preview',200,auth(student)); assert.match(preview.headers.get('content-disposition') ?? '',/^inline/); assert.deepEqual(Buffer.from(await preview.arrayBuffer()),pdf);
      const history = () => json<{ total: number }>('self download history','/api/v1/download-history',200,auth(student)); assert.equal((await history()).total,0);
      const download = await request('explicit download',resourcePath+'/files/'+file.id+'/download',200,auth(student)); assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf); assert.equal((await history()).total,1);
      await json('personal save','/api/v1/saved-resources/'+resource.id,201,post(undefined,student));
      assert.equal((await json<{ recorded: boolean }>('explicit view',resourcePath+'/views',200,post(undefined,student))).recorded,true);
      assert.equal((await json<{ recorded: boolean }>('view deduplication',resourcePath+'/views',200,post(undefined,student))).recorded,false);
      const answer = await json<{ sources: { resource_id: number }[]; provider_used: boolean }>('authorized knowledge retrieval','/api/v1/assistant/query',200,post({ intent: 'grounded',question: 'Release validation PDF',resource_id: resource.id },student));
      assert.equal(answer.provider_used,false); assert.ok(answer.sources.some(source => source.resource_id === resource.id));
      await json('lecturer aggregates','/api/v1/analytics/lecturer',200,auth(lecturer));
      await json('admin aggregates','/api/v1/analytics/admin',200,auth(admin));
      console.log('PASS: Node-only real HTTP identity, review, private-file, history, engagement and assistant lifecycle');
      phase = 'read-only loopback timing smoke';
      const timing = await measure(base+'/api/v1',2);
      assert.ok(timing.every(row => row.statuses.every(status => status === 200)));
      console.log(JSON.stringify({ kind: 'development_smoke',fixture: 'owned release database; not a load test or performance SLA',results: timing }));
    } finally {
      if (app) await app.close();
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env,saved);
      await removeOwnedTemporary(root,'eduvault-phase13-release-');
    }
  });
  console.log('PASS: release validation complete; only owned disposable databases and private fixtures were changed.');
}
main().catch(error => {
  console.error(error instanceof ReleaseFailure ? error.message : 'Release validation failed during '+phase+'. Private details suppressed.');
  if (!(error instanceof ReleaseFailure)) safeException(error);
  process.exitCode = 1;
});
