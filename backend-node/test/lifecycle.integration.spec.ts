import { AssistantProvider } from '../src/assistant/assistant.provider';
import { cookie, isolated, origin, passphrase } from './support/context';
import { pdfFixture } from './support/documents';
import { fixture } from './support/resource-fixture';

// One continuous HTTP workflow exercises the interactions between subsystems,
// not just their individual endpoints. Only initial Admin/Lecturer bootstrap is
// performed by the owned fixture; all learning mutations go through the API.
test('course learning lifecycle revokes and restores every current-content surface without rewriting history', () => isolated(async context => {
  const f = await fixture(context);
  const login = await context.api.post('/api/v1/auth/login').set('Origin',origin)
    .field('username','student@example.edu').field('password',passphrase).field('remember_me','').expect(200);
  const refreshed = await context.api.post('/api/v1/auth/refresh').set('Origin',origin).set('Cookie',cookie(login)).expect(200);
  const student = refreshed.body.access_token as string;
  const term = await context.api.post('/api/v1/academic-terms').auth(f.admin,{ type: 'bearer' })
    .send({ name: 'Lifecycle term',code: 'LC13',start_date: '2026-01-01',end_date: '2027-12-31' }).expect(201);
  const course = await context.api.post('/api/v1/courses').auth(f.lecturer,{ type: 'bearer' })
    .send({ subject_id: f.subject.id,academic_term_id: term.body.id,code: 'LC13',section: 'A',title: 'Lifecycle course' }).expect(201);
  const courseId = course.body.id as number, hub = `/api/v1/courses/${courseId}`;
  const enrollment = await context.api.post(`${hub}/students`).auth(f.lecturer,{ type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
  await context.api.patch(f.base).auth(f.lecturer,{ type: 'bearer' }).send({ visibility: 'course',course_ids: [courseId] }).expect(200);
  const pdf = pdfFixture('Lifecycle algorithms are studied within the authorized course.');
  const video = Buffer.concat([Buffer.from('000000186674797069736F6D0000020069736F6D69736F32','hex'),Buffer.alloc(128,42)]);
  const document = await f.upload(pdf,'lifecycle.pdf').expect(201);
  const movie = await f.upload(video,'lifecycle.mp4','video/mp4').expect(201);
  await context.api.get(f.base).auth(student,{ type: 'bearer' }).expect(404);
  expect((await f.approve()).body.decision).toBe('approved');
  await context.api.get(f.base).expect(404);
  await context.api.get(f.base).auth(student,{ type: 'bearer' }).expect(200);
  const pdfPath = `${f.base}/files/${document.body.id}`, mediaPath = `${f.base}/files/${movie.body.id}`;
  const preview = await context.api.get(`${pdfPath}/preview`).auth(student,{ type: 'bearer' }).expect(200);
  expect(preview.body).toEqual(pdf); expect(preview.headers['content-disposition']).toMatch(/^inline/);
  const issued = await context.api.post(`${mediaPath}/stream-session`).set('Origin',origin).auth(student,{ type: 'bearer' }).expect(200);
  const credential = cookie(issued);
  const bytes = (path: string,range?: string) => {
    const call = context.api.get(path).set('Cookie',credential).buffer(true).parse((response,done) => {
      const chunks: Buffer[] = []; response.on('data',(chunk: Buffer) => chunks.push(chunk));
      response.on('end',() => done(null,Buffer.concat(chunks))); response.on('error',done);
    });
    return range ? call.set('Range',range) : call;
  };
  expect((await bytes(`${mediaPath}/stream`).expect(200)).body).toEqual(video);
  expect((await bytes(`${mediaPath}/stream`,'bytes=4-15').expect(206)).body).toEqual(video.subarray(4,16));
  await bytes(`${mediaPath}/stream`,'bytes=9000-').expect(416);
  await context.api.put(`${mediaPath}/progress`).auth(student,{ type: 'bearer' }).send({ position_seconds: 99,duration_seconds: 100 }).expect(200);
  expect(await context.database.download_history.count()).toBe(0);
  expect(await context.database.resource_view_history.count()).toBe(0);
  const downloaded = await context.api.get(`${pdfPath}/download`).auth(student,{ type: 'bearer' }).expect(200);
  expect(downloaded.body).toEqual(pdf);
  await context.api.post(`${f.base}/views`).auth(student,{ type: 'bearer' }).expect(200);
  await context.api.post(`/api/v1/saved-resources/${f.id}`).auth(student,{ type: 'bearer' }).expect(201);
  const question = await context.api.post(`${f.base}/questions`).auth(student,{ type: 'bearer' })
    .send({ course_id: courseId,title: 'How do lifecycle algorithms work?',body: 'Explain the authorized course material.' }).expect(201);
  const repliesPath = `/api/v1/questions/${question.body.id}/replies`;
  await context.api.post(repliesPath).auth(f.lecturer,{ type: 'bearer' }).send({ body: 'Read the first PDF page.' }).expect(201);
  const notices = await context.api.get('/api/v1/notifications').auth(student,{ type: 'bearer' }).expect(200);
  expect(notices.body.items.some((notice: { type: string; available: boolean }) => notice.type === 'reply' && notice.available)).toBe(true);
  const ask = (intent: string) => context.api.post('/api/v1/assistant/query').auth(student,{ type: 'bearer' })
    .send({ question: 'Explain lifecycle algorithms',intent,course_id: courseId,...(intent === 'grounded' ? { resource_id: f.id } : {}) });
  const provider = context.app.get(AssistantProvider), configured = jest.spyOn(provider,'configured','get').mockReturnValue(true);
  const generate = jest.spyOn(provider,'generate').mockResolvedValue('Study the authorized lifecycle [1].');
  try {
    expect((await ask('study_recommendations').expect(200)).body.provider_used).toBe(false);
    expect(generate).not.toHaveBeenCalled();
    const answer = await ask('grounded').expect(200);
    expect(answer.body).toMatchObject({ response_type: 'generated',provider_used: true,sources: [{ resource_id: f.id,file_id: document.body.id }] });
    expect(generate.mock.calls[0]![1]).not.toContain('student@example.edu');
    const snapshot = (await context.api.get('/api/v1/download-history').auth(student,{ type: 'bearer' }).expect(200)).body.items[0].snapshot;
    const metrics = await context.api.get(`${hub}/analytics`).auth(f.lecturer,{ type: 'bearer' }).expect(200);
    expect(metrics.body).toMatchObject({ active_students: 1,unique_student_viewers: 1,unique_student_downloaders: 1,video_started_students: 1,video_completed_students: 1 });
    await context.api.get(`${hub}/analytics`).auth(student,{ type: 'bearer' }).expect(404);
    await context.api.patch(`${hub}/students/${f.studentId}`).auth(f.lecturer,{ type: 'bearer' }).send({ status: 'removed' }).expect(200);
    for (const path of [hub,f.base,`${pdfPath}/preview`,`${pdfPath}/download`,`${mediaPath}/progress`,repliesPath]) {
      await context.api.get(path).auth(student,{ type: 'bearer' }).expect(404);
    }
    await bytes(`${mediaPath}/stream`,'bytes=0-7').expect(404);
    await ask('grounded').expect(404); expect(generate).toHaveBeenCalledTimes(1);
    const downloads = await context.api.get('/api/v1/download-history').auth(student,{ type: 'bearer' }).expect(200);
    expect(downloads.body.items[0]).toMatchObject({ available: false,resource: null,file: null,snapshot });
    const views = await context.api.get('/api/v1/view-history').auth(student,{ type: 'bearer' }).expect(200);
    expect(views.body.items[0]).toMatchObject({ available: false,resource: null });
    expect((await context.api.get('/api/v1/saved-resources').auth(student,{ type: 'bearer' }).expect(200)).body.items).toEqual([]);
    const history = await context.api.get('/api/v1/assistant/history').auth(student,{ type: 'bearer' }).expect(200);
    expect(history.body.find((row: { response: { sources: unknown[] } }) => row.response.sources.length).response.sources[0].url).toBeNull();
    const removedNotices = await context.api.get('/api/v1/notifications').auth(student,{ type: 'bearer' }).expect(200);
    expect(removedNotices.body.items.filter((notice: { type: string }) => notice.type === 'reply').every((notice: { available: boolean; target_url: unknown }) => !notice.available && notice.target_url === null)).toBe(true);
    const restored = await context.api.post(`${hub}/students`).auth(f.lecturer,{ type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
    expect(restored.body.id).toBe(enrollment.body.id);
    await context.api.get(f.base).auth(student,{ type: 'bearer' }).expect(200);
    await bytes(`${mediaPath}/stream`,'bytes=-8').expect(206);
    expect((await context.api.get('/api/v1/download-history').auth(student,{ type: 'bearer' }).expect(200)).body.items[0]).toMatchObject({ available: true,snapshot });
    expect((await context.api.get('/api/v1/saved-resources').auth(student,{ type: 'bearer' }).expect(200)).body.total).toBe(1);
    expect(await context.database.download_history.count()).toBe(1);
    expect(await context.database.resource_view_history.count()).toBe(1);
    expect(await context.database.resource_reviews.count()).toBe(1);
  } finally { generate.mockRestore(); configured.mockRestore(); }
}),120000);
