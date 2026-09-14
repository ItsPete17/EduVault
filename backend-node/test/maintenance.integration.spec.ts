import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { MaintenanceService } from '../src/cli/maintenance.service';
import { Configuration } from '../src/config/settings';
import { CatalogService } from '../src/catalog/catalog.service';
import { ReviewService } from '../src/reviews/review.service';
import { isolated, passphrase } from './support/context';
import { fixture } from './support/resource-fixture';

describe('Node-only maintenance on a fresh Prisma database', () => {
  jest.setTimeout(120000);
  test('compiled CLI bootstraps verified elevated accounts, never exposes passwords, and seeds idempotently', () => isolated(async context => {
    const run = (args: string[],input?: string) => spawnSync(process.execPath,['dist/cli/main.js',...args],{ env: process.env,input,encoding: 'utf8',windowsHide: true,timeout: 30000 });
    const admin = run(['create-admin','--full-name','Bootstrap Admin','--email','BOOTSTRAP@example.edu','--password-stdin'],passphrase+'\n'+passphrase+'\n');
    expect(admin.status).toBe(0); expect(JSON.parse(admin.stdout).role).toBe('admin');
    expect(admin.stdout+admin.stderr).not.toContain(passphrase); expect(admin.stdout+admin.stderr).not.toContain('$argon2');
    const row = await context.database.users.findUniqueOrThrow({ where: { email: 'bootstrap@example.edu' } });
    expect(row.email_verified_at).not.toBeNull(); expect(row.hashed_password).toMatch(/^\$argon2id\$/);
    const login = await context.api.post('/api/v1/auth/login').type('form').send({ username: row.email,password: passphrase }).expect(200);
    await context.api.get('/api/v1/account').auth(login.body.access_token,{ type: 'bearer' }).expect(200);
    const duplicate = run(['create-lecturer','--full-name','Do not replace','--email',row.email,'--password-stdin'],passphrase+'\n'+passphrase+'\n');
    expect(duplicate.status).toBe(1); expect((await context.database.users.findUniqueOrThrow({ where: { id: row.id } })).role).toBe('admin');
    const lecturer = run(['create-lecturer','--full-name','Bootstrap Lecturer','--email','bootstrap.lecturer@example.edu','--password-stdin'],passphrase+'\n'+passphrase+'\n');
    expect(lecturer.status).toBe(0); expect(JSON.parse(lecturer.stdout).role).toBe('lecturer');
    expect(await context.database.course_instructors.count()).toBe(0);
    const seeded = run(['seed-catalog']); expect(seeded.status).toBe(0); expect(JSON.parse(seeded.stdout)).toEqual({ categories: 5,subjects: 5 });
    const existing = await context.database.categories.findFirstOrThrow();
    await context.database.categories.update({ where: { id: existing.id },data: { description: 'Keep customized description' } });
    const repeated = run(['seed-catalog']); expect(repeated.status).toBe(0); expect(JSON.parse(repeated.stdout)).toEqual({ categories: 0,subjects: 0 });
    expect((await context.database.categories.findUniqueOrThrow({ where: { id: existing.id } })).description).toBe('Keep customized description');
    const unsupported = run(['create-admin','--password','must-not-accept']); expect(unsupported.status).toBe(1); expect(unsupported.stderr).not.toContain('must-not-accept');
  }));
  test('purge defaults to dry-run, retains recent revoked sessions, and never touches learning data; development approval stays audited', () => isolated(async context => {
    const f = await fixture(context), configuration = context.app.get(Configuration);
    const service = new MaintenanceService(context.database,configuration,context.app.get(CatalogService),context.app.get(ReviewService));
    await f.upload().expect(201);
    await expect(service.approveDevelopment(f.id,'admin@example.edu')).rejects.toThrow();
    configuration.value.appEnv = 'development';
    await service.approveDevelopment(f.id,'admin@example.edu');
    expect(await context.database.resource_reviews.count({ where: { resource_id: f.id,decision: 'approved' } })).toBe(1);
    const old = new Date(Date.now()-10*86400000), recent = new Date(Date.now()-86400000);
    const expiredId = randomUUID(), retainedId = randomUUID();
    for (const [id,expires] of [[expiredId,old],[retainedId,recent]] as const) {
      await context.database.user_sessions.create({ data: { id,user_id: f.studentId,created_at: new Date(Date.now()-20*86400000),last_seen_at: old,
        expires_at: expires,revoked_at: recent,device_label: 'Synthetic expired device',auth_method: 'password',remember_me: false } });
      await context.database.refresh_credentials.create({ data: { token_hash: id.replaceAll('-','').padEnd(64,'a'),session_id: id,created_at: old } });
    }
    await context.database.account_tokens.create({ data: { token_hash: 'e'.repeat(64),user_id: f.studentId,purpose: 'reset_password',email: 'student@example.edu',created_at: old,expires_at: old } });
    await context.database.oauth_attempts.create({ data: { state_hash: 'f'.repeat(64),expires_at: old } });
    expect(await service.purgeIdentity()).toEqual({ account_tokens: 1,oauth_attempts: 1,user_sessions: 1 });
    expect(await context.database.user_sessions.findUnique({ where: { id: expiredId } })).not.toBeNull();
    await expect(service.purgeIdentity(true,6)).rejects.toThrow();
    expect(await service.purgeIdentity(true,7)).toEqual({ account_tokens: 1,oauth_attempts: 1,user_sessions: 1 });
    expect(await context.database.user_sessions.findUnique({ where: { id: expiredId } })).toBeNull();
    expect(await context.database.refresh_credentials.count({ where: { session_id: expiredId } })).toBe(0);
    expect(await context.database.user_sessions.findUnique({ where: { id: retainedId } })).not.toBeNull();
    expect(await context.database.resources.count()).toBe(1); expect(await context.database.resource_reviews.count()).toBe(1);
    await context.api.get('/api/v1/account').auth(f.student,{ type: 'bearer' }).expect(200);
  }));
});
