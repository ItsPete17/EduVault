import { isolated } from './support/context';
import { fixture } from './support/resource-fixture';

test('analytics use current DISTINCT Student cohorts and restrict named engagement to course managers', () => isolated(async context => {
  const f = await fixture(context);
  const term = await context.api.post('/api/v1/academic-terms').auth(f.admin, { type: 'bearer' }).send({ name: 'Analytics term', code: 'AN26', start_date: '2026-08-01', end_date: '2026-12-01' }).expect(201);
  const course = await context.api.post('/api/v1/courses').auth(f.lecturer, { type: 'bearer' }).send({ subject_id: f.subject.id, academic_term_id: term.body.id, code: 'AN13', section: 'A', title: 'Engagement course' }).expect(201);
  const base = `/api/v1/courses/${course.body.id}`;
  await context.api.post(`${base}/students`).auth(f.lecturer, { type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
  const second = await context.database.users.create({ data: { full_name: 'Second Student', email: 'second@example.edu', role: 'student', is_active: true, email_verified_at: new Date() } });
  await context.api.post(`${base}/students`).auth(f.lecturer, { type: 'bearer' }).send({ email: second.email }).expect(201);
  await context.api.patch(f.base).auth(f.lecturer, { type: 'bearer' }).send({ visibility: 'course', course_ids: [course.body.id] }).expect(200);
  const attachment = await f.upload().expect(201); await f.approve();
  await context.api.post(`${f.base}/views`).auth(f.student, { type: 'bearer' }).expect(200);
  await context.api.post(`${f.base}/views`).auth(f.lecturer, { type: 'bearer' }).expect(200);
  for (let i=0;i<2;i++) await context.api.get(`${f.base}/files/${attachment.body.id}/download`).auth(f.student, { type: 'bearer' }).expect(200);
  // Same student starts two videos: unique video counts must remain one.
  for (let i=0;i<2;i++) {
    const file = await context.database.resource_files.create({ data: { resource_id: f.id, original_filename: `Video ${i}.mp4`, stored_filename: `test-video-${i}.mp4`, storage_path: `tests/video-${i}.mp4`, extension: 'mp4', mime_type: 'video/mp4', file_size: 20n } });
    await context.database.media_progress.create({ data: { user_id: f.studentId, resource_file_id: file.id, first_started_at: new Date(), last_watched_at: new Date(), last_position_seconds: 95, max_position_seconds: 95, duration_seconds: 100, completed_at: new Date() } });
  }
  await context.api.get(`${base}/analytics`).auth(f.student, { type: 'bearer' }).expect(404);
  await context.api.get(`${base}/resources/${f.id}/engagement`).auth(f.student, { type: 'bearer' }).expect(404);
  await context.api.get('/api/v1/analytics/admin').auth(f.lecturer, { type: 'bearer' }).expect(403);
  const metrics = await context.api.get(`${base}/analytics`).auth(f.lecturer, { type: 'bearer' }).expect(200);
  expect(metrics.body).toMatchObject({ active_students: 2, resource_count: 1, total_views: 1, unique_student_viewers: 1, total_downloads: 2,
    unique_student_downloaders: 1, video_started_students: 1, video_completed_students: 1 });
  expect(JSON.stringify(metrics.body)).not.toContain(second.email);
  const resources = await context.api.get(`${base}/analytics/resources`).auth(f.lecturer, { type: 'bearer' }).expect(200);
  expect(resources.body.items[0]).toMatchObject({ resource_id: f.id, active_students: 2, not_viewed: 1, not_downloaded: 1 });
  const names = await context.api.get(`${base}/resources/${f.id}/engagement?status=not_viewed`).auth(f.lecturer, { type: 'bearer' }).expect(200);
  expect(names.body.items).toHaveLength(1);
  expect(names.body.items[0]).toMatchObject({ user_id: second.id, email: second.email, view_count: 0, download_count: 0 });
  const global = await context.api.get('/api/v1/analytics/lecturer').auth(f.lecturer, { type: 'bearer' }).expect(200);
  expect(global.body).toMatchObject({ total_views: 2, total_downloads: 2, resources: { total: 1, approved: 1 } });
  expect(JSON.stringify(global.body)).not.toContain(second.email);
  const personal = await context.api.get('/api/v1/analytics/me').auth(f.student, { type: 'bearer' }).expect(200);
  expect(personal.body).toMatchObject({ total_views: 1, total_downloads: 2, downloads_this_month: 2 });
  const summary = await context.api.get('/api/v1/courses/summary').auth(f.student, { type: 'bearer' }).expect(200);
  expect(summary.body).toEqual({ active_courses: 1, active_students: 1, pending_enrollments: 0, unresolved_questions: 0 });
  await context.database.users.update({ where: { id: second.id }, data: { is_active: false } });
  const active = await context.api.get(`${base}/analytics`).auth(f.admin, { type: 'bearer' }).expect(200);
  expect(active.body.active_students).toBe(1);
  await context.api.patch(`${base}/students/${f.studentId}`).auth(f.lecturer, { type: 'bearer' }).send({ status: 'removed' }).expect(200);
  const removed = await context.api.get(`${base}/analytics`).auth(f.admin, { type: 'bearer' }).expect(200);
  expect(removed.body).toMatchObject({ active_students: 0, total_downloads: 0, total_views: 0, video_started_students: 0 });
  await context.api.patch(f.base).auth(f.lecturer, { type: 'bearer' }).send({ title: 'Private resubmission' }).expect(200);
  await context.api.get(`${base}/resources/${f.id}/engagement`).auth(f.admin, { type: 'bearer' }).expect(404);
  const admin = await context.api.get('/api/v1/analytics/admin').auth(f.admin, { type: 'bearer' }).expect(200);
  expect(admin.body.top_downloaded).toEqual([]);
  expect(admin.body.resources.pending).toBe(1);
}));
