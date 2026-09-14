import { isolated } from './support/context';
import { fixture } from './support/resource-fixture';

describe('discussions, announcements and generic notifications', () => {
  test('public questions preserve authors and removed text, with self-scoped notifications', () => isolated(async context => {
    const f = await fixture(context);
    await f.upload().expect(201);
    await f.approve();
    const input = { title: 'How does this algorithm work?', body: 'Please explain the second step.' };
    await context.api.post(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).send({ ...input, course_id: 99 }).expect(404);
    const question = await context.api.post(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).send(input).expect(201);
    const path = `/api/v1/questions/${question.body.id}`;
    await context.api.patch(path).auth(f.student, { type: 'bearer' }).send({ is_pinned: true }).expect(403);
    const notices = await context.api.get('/api/v1/notifications').auth(f.lecturer, { type: 'bearer' }).expect(200);
    const notice = notices.body.items.find((row: { type: string }) => row.type === 'question');
    expect(notice).toMatchObject({ available: true, target_url: `/resources/${f.id}` });
    expect(JSON.stringify(notice)).not.toContain(input.title);
    await context.api.patch(`/api/v1/notifications/${notice.id}/read`).auth(f.student, { type: 'bearer' }).expect(404);
    await context.api.patch(`/api/v1/notifications/${notice.id}/read`).auth(f.lecturer, { type: 'bearer' }).expect(204);
    const reply = await context.api.post(`${path}/replies`).auth(f.lecturer, { type: 'bearer' }).send({ body: 'The second step sorts the input.' }).expect(201);
    await context.api.put(`/api/v1/replies/${reply.body.id}`).auth(f.student, { type: 'bearer' }).send({ body: 'Cannot edit the instructor reply.' }).expect(403);
    await context.api.patch(path).auth(f.lecturer, { type: 'bearer' }).send({ status: 'resolved' }).expect(204);
    await context.api.put(path).auth(f.student, { type: 'bearer' }).send(input).expect(403);
    await context.api.post(`${path}/replies`).auth(f.student, { type: 'bearer' }).send({ body: 'Thank you.' }).expect(201);
    await context.api.delete(`/api/v1/replies/${reply.body.id}`).auth(f.lecturer, { type: 'bearer' }).expect(204);
    const replies = await context.api.get(`${path}/replies`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(replies.body.items[0]).toMatchObject({ body: 'This post was removed.', is_hidden: true, author: { id: f.lecturerId }, can_edit: false });
    await context.api.patch(path).auth(f.admin, { type: 'bearer' }).send({ is_hidden: true }).expect(204);
    const questions = await context.api.get(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(questions.body.items[0]).toMatchObject({ title: 'Removed question', body: 'This post was removed.', author: { id: f.studentId }, reply_count: 2 });
    const search = await context.api.get(`${f.base}/questions?search=algorithm`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(search.body.items).toEqual([]);
    await context.api.post(`${path}/replies`).auth(f.lecturer, { type: 'bearer' }).send({ body: 'Hidden cannot receive replies.' }).expect(409);
    expect(await context.database.resource_questions.count()).toBe(1);
    expect(await context.database.resource_question_replies.count()).toBe(2);
    await context.api.patch(f.base).auth(f.lecturer, { type: 'bearer' }).send({ title: 'Private current title' }).expect(200);
    const studentNotices = await context.api.get('/api/v1/notifications').auth(f.student, { type: 'bearer' }).expect(200);
    const replyNotice = studentNotices.body.items.find((row: { type: string }) => row.type === 'reply');
    expect(replyNotice).toMatchObject({ available: false, target_url: null });
    expect(JSON.stringify(studentNotices.body)).not.toContain('Private current title');
    await context.api.post('/api/v1/notifications/read-all').auth(f.student, { type: 'bearer' }).expect(204);
    await context.api.get('/api/v1/notifications/unread-count').auth(f.student, { type: 'bearer' }).expect(200, { count: 0 });
  }));

  test('shared course resources never share discussions; archived hubs are read-only', () => isolated(async context => {
    const f = await fixture(context);
    const term = await context.api.post('/api/v1/academic-terms').auth(f.admin, { type: 'bearer' }).send({ name: 'Term thirteen', code: 'T13', start_date: '2026-08-01', end_date: '2026-12-01' }).expect(201);
    const courses: number[] = [];
    for (const section of ['A','B']) {
      const result = await context.api.post('/api/v1/courses').auth(f.lecturer, { type: 'bearer' }).send({ subject_id: f.subject.id, academic_term_id: term.body.id, code: 'CS13', section, title: `Class ${section}` }).expect(201);
      courses.push(result.body.id as number);
    }
    const [a,b] = courses as [number,number];
    const base = `/api/v1/courses/${a}`;
    await context.api.post(`${base}/students`).auth(f.lecturer, { type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
    await context.api.patch(f.base).auth(f.lecturer, { type: 'bearer' }).send({ visibility: 'course', course_ids: courses }).expect(200);
    await f.upload().expect(201); await f.approve();
    const input = { title: 'Question only for class A', body: 'Details for this class.' };
    await context.api.post(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).send(input).expect(404);
    await context.api.post(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).send({ ...input, course_id: b }).expect(404);
    const question = await context.api.post(`${f.base}/questions`).auth(f.student, { type: 'bearer' }).send({ ...input, course_id: a }).expect(201);
    await context.api.get(`${f.base}/questions?course_id=${b}`).auth(f.student, { type: 'bearer' }).expect(404);
    const bQuestions = await context.api.get(`${f.base}/questions?course_id=${b}`).auth(f.lecturer, { type: 'bearer' }).expect(200);
    expect(bQuestions.body.items).toEqual([]);
    const attention = await context.api.get('/api/v1/courses/attention').auth(f.lecturer, { type: 'bearer' }).expect(200);
    expect(attention.body.items[0].id).toBe(question.body.id);
    await context.api.get('/api/v1/courses/attention').auth(f.student, { type: 'bearer' }).expect(403);
    const post = await context.api.post(`${base}/announcements`).auth(f.lecturer, { type: 'bearer' }).send({ title: 'Class A announcement', body: 'Private announcement details', is_pinned: true }).expect(201);
    const feed = await context.api.get('/api/v1/courses/announcements').auth(f.student, { type: 'bearer' }).expect(200);
    expect(feed.body.items).toHaveLength(1);
    const studentNotices = await context.api.get('/api/v1/notifications').auth(f.student, { type: 'bearer' }).expect(200);
    expect(JSON.stringify(studentNotices.body)).not.toContain('Private announcement details');
    await context.api.patch(base).auth(f.admin, { type: 'bearer' }).send({ status: 'archived' }).expect(200);
    const archived = await context.api.get(`${base}/questions`).auth(f.student, { type: 'bearer' }).expect(200);
    expect(archived.body.items[0]).toMatchObject({ can_edit: false, can_moderate: false });
    await context.api.post(`/api/v1/questions/${question.body.id}/replies`).auth(f.admin, { type: 'bearer' }).send({ body: 'Archived write' }).expect(409);
    await context.api.delete(`${base}/announcements/${post.body.id}`).auth(f.admin, { type: 'bearer' }).expect(409);
    await context.api.patch(base).auth(f.admin, { type: 'bearer' }).send({ status: 'active' }).expect(200);
    await context.api.delete(`${base}/announcements/${post.body.id}`).auth(f.lecturer, { type: 'bearer' }).expect(204);
    expect(await context.database.course_announcements.count({ where: { is_archived: true } })).toBe(1);
    await context.api.patch(`${base}/students/${f.studentId}`).auth(f.lecturer, { type: 'bearer' }).send({ status: 'removed' }).expect(200);
    await context.api.get(`/api/v1/questions/${question.body.id}/replies`).auth(f.student, { type: 'bearer' }).expect(404);
    // Resource ownership does not substitute for membership in a discussion.
    await context.api.delete(`${base}/instructors/${f.lecturerId}`).auth(f.admin, { type: 'bearer' }).expect(200);
    await context.api.get(f.base).auth(f.lecturer, { type: 'bearer' }).expect(200);
    await context.api.get(`${f.base}/questions?course_id=${a}`).auth(f.lecturer, { type: 'bearer' }).expect(404);
  }));
});
