import { createHash } from 'node:crypto';
import { cookie, isolated, origin } from './support/context';
import { fixture } from './support/resource-fixture';
import { fernetDecrypt, fernetEncrypt } from '../src/common/fernet';
import { singleRange } from '../src/media/media.service';

const video = Buffer.concat([Buffer.from('000000186674797069736F6D0000020069736F6D69736F32','hex'),Buffer.alloc(128,42)]);
describe('media credential, ranges and progress', () => {
  test('Fernet decrypts a frozen Python cryptography vector and validates signature/TTL', () => {
    const key = createHash('sha256').update('phase13-fixed-test-key').digest();
    // Generated once using Python cryptography.Fernet.encrypt_at_time with a
    // synthetic key/message. No Python installation is used by this test.
    const vector = 'gAAAAABlU_EAUAvLXI6zZkswWtibWmlMgTuA2J7W-p8KKv6na8vaaAwkp9v09535rG8oI3SoeQhX_LQqCEJu6LC3jjvtkQIZt3PAEtb-NDsqWLXeAHQ5epgLjzbDQKrcAC6RgnIfZmVz';
    expect(fernetDecrypt(key,vector,300,1700000200)).toBe('phase13 interoperability fixture');
    expect(() => fernetDecrypt(key,vector,300,1700000301)).toThrow();
    expect(() => fernetDecrypt(key,vector,300,1699999939)).toThrow();
    expect(() => fernetDecrypt(key,vector.slice(0,-4)+'AAAA',300,1700000200)).toThrow();
    const generated = fernetEncrypt(key,'Node cookie fixture',1700000000);
    expect(fernetDecrypt(key,generated,300,1700000001)).toBe('Node cookie fixture');
  });
  test.each([
    [undefined, { start: 0, length: 10, partial: false }], ['bytes=0-2',{ start: 0,length: 3,partial: true }],
    ['bytes=7-',{ start: 7,length: 3,partial: true }], ['bytes=-2',{ start: 8,length: 2,partial: true }],
    ['bytes=-999999999999999999999999',{ start: 0,length: 10,partial: true }],
  ])('single range %s', (input,result) => { expect(singleRange(input as string | undefined,10)).toEqual(result); });
  test.each(['bytes=-0','bytes=10-','bytes=5-2','bytes=','bytes=-','bytes=0-1,3-4','items=0-1','bytes=999999999999999999999999-'])('rejects range %s', input => {
    expect(() => singleRange(input,10)).toThrow();
  });
  test('native range requests use only a scoped cookie and never create view/download history', () => isolated(async context => {
    const f = await fixture(context);
    const file = await f.upload(video,'lecture.mp4','video/mp4').expect(201); await f.approve();
    const base = `${f.base}/files/${file.body.id}`;
    await context.api.post(`${base}/stream-session`).auth(f.student, { type: 'bearer' }).expect(403);
    const issued = await context.api.post(`${base}/stream-session`).set('Origin',origin).auth(f.student, { type: 'bearer' }).expect(200);
    const credential = cookie(issued), stream = issued.body.stream_path as string;
    expect(issued.body).toEqual({ stream_path: `${base}/stream`, expires_in: 300 });
    expect(issued.headers['set-cookie']?.[0]).toContain(`Path=${base}/stream;`);
    expect(issued.headers['set-cookie']?.[0]).toContain('HttpOnly');
    expect(issued.headers['set-cookie']?.[0]).toContain('SameSite=Lax');
    expect(credential).not.toContain(f.student);
    await context.api.get(stream).auth(f.student, { type: 'bearer' }).expect(401);
    const ranged = await context.api.get(stream).set('Cookie',credential).set('Range','bytes=0-7').expect(206);
    expect(ranged.headers['content-range']).toBe(`bytes 0-7/${video.length}`);
    expect(ranged.headers['content-length']).toBe('8');
    expect(ranged.headers['cache-control']).toBe('private, no-store');
    const invalid = await context.api.get(stream).set('Cookie',credential).set('Range','bytes=0-1,3-4').expect(416);
    expect(invalid.headers['content-range']).toBe(`bytes */${video.length}`);
    await context.api.get(stream).set('Cookie',credential).set('Sec-Fetch-Site','cross-site').expect(403);
    await context.api.get(stream).set('Cookie',credential).set('Origin','https://untrusted.example').expect(403);
    await context.api.get(`${f.base}/files/999/stream`).set('Cookie',credential).expect(401);
    await context.api.get(stream).set('Cookie',credential).expect(200);
    expect(await context.database.download_history.count()).toBe(0);
    expect(await context.database.resource_view_history.count()).toBe(0);
    await context.api.patch(f.base).auth(f.lecturer, { type: 'bearer' }).send({ title: 'Changed pending video' }).expect(200);
    await context.api.get(stream).set('Cookie',credential).expect(404);
    await f.approve();
    await context.api.patch(`/api/v1/admin/users/${f.studentId}`).auth(f.admin, { type: 'bearer' }).send({ is_active: false }).expect(200);
    await context.api.get(stream).set('Cookie',credential).expect(401);
    await context.api.patch(`/api/v1/admin/users/${f.studentId}`).auth(f.admin, { type: 'bearer' }).send({ is_active: true }).expect(200);
    await context.api.get(stream).set('Cookie',credential).expect(401);
  }));
  test('concurrent progress keeps monotonic maximum and completion without inventing attendance', () => isolated(async context => {
    const f = await fixture(context);
    const file = await f.upload(video,'progress.mp4','video/mp4').expect(201); await f.approve();
    const path = `${f.base}/files/${file.body.id}/progress`;
    const empty = await context.api.get(path).auth(f.student, { type: 'bearer' }).expect(200);
    expect(empty.body).toBeNull();
    await Promise.all([90,10].map(position => context.api.put(path).auth(f.student, { type: 'bearer' }).send({ position_seconds: position, duration_seconds: 100, ended: true }).expect(200)));
    const first = await context.api.get(path).auth(f.student, { type: 'bearer' }).expect(200);
    expect(first.body.max_position_seconds).toBe(90);
    expect(first.body.completed_at).toBeNull();
    const completed = await context.api.put(path).auth(f.student, { type: 'bearer' }).send({ position_seconds: 99, duration_seconds: 100 }).expect(200);
    expect(completed.body.completed_at).not.toBeNull();
    const replay = await context.api.put(path).auth(f.student, { type: 'bearer' }).send({ position_seconds: 1 }).expect(200);
    expect(replay.body).toMatchObject({ max_position_seconds: 99, last_position_seconds: 1, duration_seconds: 100, completed_at: completed.body.completed_at });
    const lecturer = await context.api.get(path).auth(f.lecturer, { type: 'bearer' }).expect(200);
    expect(lecturer.body).toBeNull();
    await context.api.put(path).auth(f.student, { type: 'bearer' }).send({ position_seconds: -1 }).expect(422);
    expect(await context.database.media_progress.count()).toBe(1);
    expect(await context.database.download_history.count()).toBe(0);
    expect(await context.database.resource_view_history.count()).toBe(0);
  }));
});
