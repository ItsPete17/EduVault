import { isolated } from './support/context';
import { fixture } from './support/resource-fixture';
import { institutionalTime } from '../src/courses/schedule.service';
import { scheduleInput } from '../src/courses/schedule.schemas';

describe('institutional schedules', () => {
  test('DST gaps are skipped and overlaps choose fold zero', () => {
    expect(institutionalTime('2026-03-08', '02:30:00', 'America/New_York')).toBeNull();
    expect(institutionalTime('2026-11-01', '01:30:00', 'America/New_York')?.toUTC().toISO()).toBe('2026-11-01T05:30:00.000Z');
    expect(institutionalTime('2026-09-14', '09:00:00', 'Asia/Ho_Chi_Minh')?.offset).toBe(420);
  });
  test('wall time validation preserves microseconds and rejects UTC offsets', () => {
    const rule = { day_of_week: 0, start_time: '09:00:00', end_time: '09:00:00.000001', location: 'A', effective_start_date: '2026-09-01', effective_end_date: '2026-09-30' };
    expect(scheduleInput.safeParse(rule).success).toBe(true);
    expect(scheduleInput.safeParse({ ...rule, start_time: '09:00:00Z' }).success).toBe(false);
    expect(scheduleInput.safeParse({ ...rule, start_time: '10:00:00' }).success).toBe(false);
  });
  test('rule bounds, override retention, archived reads and soft removal', () => isolated(async context => {
    const f = await fixture(context);
    const term = await context.api.post('/api/v1/academic-terms').auth(f.admin, { type: 'bearer' }).send({ name: 'Autumn term', code: 'F26', start_date: '2026-09-01', end_date: '2026-12-01' }).expect(201);
    const course = await context.api.post('/api/v1/courses').auth(f.lecturer, { type: 'bearer' }).send({ subject_id: f.subject.id, academic_term_id: term.body.id, code: 'SC13', section: 'A', title: 'Schedule course' }).expect(201);
    const base = `/api/v1/courses/${course.body.id}`;
    await context.api.post(`${base}/students`).auth(f.lecturer, { type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
    const input = { day_of_week: 0, start_time: '09:00:00.123456', end_time: '10:30', location: 'Room 101', effective_start_date: '2026-09-01', effective_end_date: '2026-09-30' };
    await context.api.post(`${base}/schedules`).auth(f.student, { type: 'bearer' }).send(input).expect(404);
    await context.api.post(`${base}/schedules`).auth(f.lecturer, { type: 'bearer' }).send({ ...input, effective_start_date: '2026-08-01' }).expect(409);
    const created = await context.api.post(`${base}/schedules`).auth(f.lecturer, { type: 'bearer' }).send(input).expect(201);
    expect(created.body.start_time).toBe('09:00:00.123456');
    const rule = `${base}/schedules/${created.body.id}`;
    await context.api.put(`${rule}/override`).auth(f.lecturer, { type: 'bearer' }).send({ date: '2026-09-15', status: 'cancelled' }).expect(409);
    const cancelled = await context.api.put(`${rule}/override`).auth(f.lecturer, { type: 'bearer' }).send({ date: '2026-09-14', status: 'cancelled', note: 'Institutional closure' }).expect(200);
    await context.api.put(rule).auth(f.lecturer, { type: 'bearer' }).send({ ...input, day_of_week: 1 }).expect(409);
    await context.api.put(`${rule}/override`).auth(f.lecturer, { type: 'bearer' }).send({ date: '2026-09-14', status: 'changed' }).expect(422);
    const changed = await context.api.put(`${rule}/override`).auth(f.lecturer, { type: 'bearer' }).send({ date: '2026-09-14', status: 'changed', replacement_location: 'Room 202' }).expect(200);
    expect(changed.body.id).toBe(cancelled.body.id);
    const sessions = await context.api.get(`${base}/schedule?start_date=2026-09-14&days=8`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(sessions.body).toHaveLength(2);
    expect(sessions.body[0]).toMatchObject({ date: '2026-09-14', status: 'changed', location: 'Room 202', starts_at: '2026-09-14T09:00:00.123456+07:00' });
    await context.api.patch(base).auth(f.admin, { type: 'bearer' }).send({ status: 'archived' }).expect(200);
    await context.api.get(`${base}/schedule?start_date=2026-09-14`).auth(f.student, { type: 'bearer' }).expect(200);
    const general = await context.api.get('/api/v1/courses/upcoming?start_date=2026-09-14').auth(f.student, { type: 'bearer' }).expect(200);
    expect(general.body).toEqual([]);
    await context.api.delete(rule).auth(f.admin, { type: 'bearer' }).expect(409);
    await context.api.patch(base).auth(f.admin, { type: 'bearer' }).send({ status: 'active' }).expect(200);
    await context.api.delete(rule).auth(f.lecturer, { type: 'bearer' }).expect(204);
    const rules = await context.api.get(`${base}/schedules`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(rules.body).toEqual([]);
    expect(await context.database.course_schedules.count()).toBe(1);
    expect(await context.database.course_schedule_overrides.count()).toBe(1);
  }));
});
