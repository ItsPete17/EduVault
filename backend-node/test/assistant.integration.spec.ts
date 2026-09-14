import { DateTime } from 'luxon';
import { AssistantProvider } from '../src/assistant/assistant.provider';
import { Configuration } from '../src/config/settings';
import { ProcessLimiter } from '../src/common/rate-limit';
import { isolated } from './support/context';
import { fixture } from './support/resource-fixture';
import { docxFixture } from './support/documents';

describe('assistant authorization and bounded snapshots', () => {
  jest.setTimeout(120000);
  afterEach(() => jest.restoreAllMocks());
  test('SQL retrieval excludes private and unrelated lecturer material before ranking; generated failures preserve safe sources', () => isolated(async context => {
    const f = await fixture(context);
    const file = await f.upload(docxFixture('Algorithms operate on authorized input.'),'algorithms.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document').expect(201);
    const ask = (token: string,body: object) => context.api.post('/api/v1/assistant/query').auth(token,{ type: 'bearer' }).send(body);
    const input = { question: 'Explain algorithms',intent: 'grounded',resource_id: f.id };
    // Even owner/Admin cannot send pending text to a provider.
    await ask(f.lecturer,input).expect(404); await ask(f.admin,input).expect(404);
    await f.approve();
    const source = await ask(f.student,input).expect(200);
    expect(source.body).toMatchObject({ response_type: 'search_results',provider_used: false,sources: [{ resource_id: f.id,file_id: file.body.id,locator: 'Paragraph 1' }] });
    expect(JSON.stringify(source.body)).not.toMatch(/storage_path|stored_filename|content_hash/);
    const caps = await context.api.get('/api/v1/assistant/capabilities').auth(f.student,{ type: 'bearer' }).expect(200);
    expect(caps.body).toMatchObject({ generation_enabled: false,history_mode: 'recent_twenty' });
    const provider = context.app.get(AssistantProvider);
    jest.spyOn(provider,'configured','get').mockReturnValue(true);
    const generate = jest.spyOn(provider,'generate').mockResolvedValue('A bounded explanation [1].');
    const generated = await ask(f.student,input).expect(200);
    expect(generated.body).toMatchObject({ response_type: 'generated',provider_used: true,answer: 'A bounded explanation [1].' });
    const sent = JSON.parse(generate.mock.calls[0]![1]);
    expect(sent).toEqual([{ source: 1,title: 'Original approved title',locator: 'Paragraph 1',text: 'Algorithms operate on authorized input.' }]);
    expect(generate.mock.calls[0]![1]).not.toContain('student@example.edu');
    generate.mockRejectedValueOnce(new Error('secret-bearing-provider-error'));
    const failed = await ask(f.student,input).expect(200);
    expect(failed.body.response_type).toBe('unavailable'); expect(failed.body.sources).toHaveLength(1);
    expect(JSON.stringify(failed.body)).not.toContain('secret-bearing');
    context.app.get(Configuration).value.aiApiKey = 'synthetic-provider-secret';
    generate.mockResolvedValueOnce('synthetic-provider-secret');
    expect((await ask(f.student,input).expect(200)).body.response_type).toBe('unavailable');
    context.app.get(Configuration).value.aiRequestTimeoutSeconds = 1;
    generate.mockImplementationOnce(() => new Promise(() => {}));
    expect((await ask(f.student,input).expect(200)).body.response_type).toBe('unavailable');
    expect(generate.mock.calls.at(-1)![2].aborted).toBe(true);
    const before = generate.mock.calls.length;
    await ask(f.student,{ question: 'nothingmatchesxyz',intent: 'grounded' }).expect(200);
    expect(generate).toHaveBeenCalledTimes(before);
    // A highly ranked public document owned by another lecturer is excluded
    // from this lecturer's assistant before LIMIT, but is available to students.
    const other = await context.database.users.create({ data: { full_name: 'Other lecturer',email: 'other@example.edu',role: 'lecturer',email_verified_at: new Date() } });
    const resource = await context.database.resources.create({ data: { title: 'Other lecturer algorithms',uploader_id: other.id,category_id: f.input.category_id,subject_id: f.subject.id,status: 'approved',approved_at: new Date() } });
    const otherFile = await context.database.resource_files.create({ data: { resource_id: resource.id,original_filename: 'other.pdf',stored_filename: 'synthetic.pdf',storage_path: 'synthetic/other.pdf',extension: 'pdf',mime_type: 'application/pdf',file_size: 1n } });
    const document = await context.database.resource_knowledge_documents.create({ data: { resource_file_id: otherFile.id,status: 'ready',extractor_version: 'text-v1' } });
    await context.database.$executeRaw`INSERT INTO resource_knowledge_chunks(knowledge_document_id,chunk_index,text,source_locator) VALUES(${document.id},0,'algorithms algorithms algorithms algorithms','Page 1')`;
    context.app.get(Configuration).value.aiTopKResourceChunks = 1;
    const lecturer = await ask(f.lecturer,{ question: 'Algorithms',intent: 'grounded' }).expect(200);
    expect(lecturer.body.sources[0].resource_id).toBe(f.id);
    const student = await ask(f.student,{ question: 'Algorithms',intent: 'grounded' }).expect(200);
    expect(student.body.sources[0].resource_id).toBe(resource.id);
    await context.api.patch(f.base).auth(f.lecturer,{ type: 'bearer' }).send({ title: 'New private title' }).expect(200);
    await ask(f.admin,input).expect(404);
    const history = await context.api.get('/api/v1/assistant/history').auth(f.student,{ type: 'bearer' }).expect(200);
    const original = history.body.find((row: { response: { sources: { resource_id: number }[] } }) => row.response.sources.some(s => s.resource_id === f.id));
    expect(original.response.sources[0]).toMatchObject({ title: 'Original approved title',url: null });
    expect(JSON.stringify(history.body)).not.toContain('New private title');
  }));

  test('course schedules, recommendations, discussions and DISTINCT cohort aggregates remain deterministic and course-scoped', () => isolated(async context => {
    const f = await fixture(context), settings = context.app.get(Configuration).value;
    const now = DateTime.now().setZone(settings.appTimezone), today = now.toISODate()!;
    const term = await context.api.post('/api/v1/academic-terms').auth(f.admin,{ type: 'bearer' }).send({ name: 'Assistant term',code: 'AI13',start_date: now.minus({ days: 7 }).toISODate(),end_date: now.plus({ days: 90 }).toISODate() }).expect(201);
    const courses: number[] = [];
    for (const section of ['A','B']) {
      const course = await context.api.post('/api/v1/courses').auth(f.lecturer,{ type: 'bearer' }).send({ subject_id: f.subject.id,academic_term_id: term.body.id,code: 'AI13',section,title: `Class ${section}` }).expect(201);
      courses.push(course.body.id as number);
    }
    const [a,b] = courses as [number,number], base = `/api/v1/courses/${a}`;
    await context.api.post(`${base}/students`).auth(f.lecturer,{ type: 'bearer' }).send({ email: 'student@example.edu' }).expect(201);
    await context.api.patch(f.base).auth(f.lecturer,{ type: 'bearer' }).send({ visibility: 'course',course_ids: courses }).expect(200);
    await f.upload(docxFixture('Course algorithms explanation.'),'course.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document').expect(201); await f.approve();
    await context.api.post(`${base}/schedules`).auth(f.lecturer,{ type: 'bearer' }).send({ day_of_week: now.weekday-1,start_time: '09:00',end_time: '10:00',location: 'Room 13',effective_start_date: today,effective_end_date: now.plus({ days: 7 }).toISODate() }).expect(201);
    await context.api.post(`${base}/announcements`).auth(f.lecturer,{ type: 'bearer' }).send({ title: 'Class A notice',body: 'Bounded course notice.' }).expect(201);
    const qa = await context.api.post(`${f.base}/questions`).auth(f.student,{ type: 'bearer' }).send({ course_id: a,title: 'Class A algorithm question',body: 'Please explain this algorithm.' }).expect(201);
    await context.api.post(`${f.base}/questions`).auth(f.lecturer,{ type: 'bearer' }).send({ course_id: b,title: 'Class B private question',body: 'Only B may see this discussion.' }).expect(201);
    const ask = (intent: string,token = f.student,course_id: number | undefined = a) => context.api.post('/api/v1/assistant/query').auth(token,{ type: 'bearer' }).send({ question: 'Explicit test question',intent,course_id });
    const provider = context.app.get(AssistantProvider); jest.spyOn(provider,'configured','get').mockReturnValue(true);
    const generate = jest.spyOn(provider,'generate').mockResolvedValue('Question summary [1].');
    expect((await ask('today_classes').expect(200)).body.facts[0].detail).toContain('09:00–10:00 · Room 13');
    expect((await ask('latest_announcements').expect(200)).body.facts[0].title).toBe('Class A notice');
    expect((await ask('study_recommendations').expect(200)).body.facts[0]).toMatchObject({ reason_code: 'UNVIEWED_RESOURCE' });
    for (const intent of ['course_engagement','low_view_resources','low_download_resources','unanswered_questions','question_summary']) await ask(intent).expect(403);
    await ask('grounded',f.student,b).expect(404);
    const low = await ask('low_view_resources',f.lecturer).expect(200);
    expect(low.body.facts[0].detail).toContain('viewed 0/1');
    await context.api.post(`${f.base}/views`).auth(f.student,{ type: 'bearer' }).expect(200);
    await context.database.resource_view_history.create({ data: { user_id: f.studentId,resource_id: f.id } });
    expect((await ask('course_engagement',f.lecturer).expect(200)).body.facts[0].detail).toContain('100%');
    expect((await ask('unviewed_resources').expect(200)).body.facts).toEqual([]);
    expect((await ask('unanswered_questions',f.lecturer).expect(200)).body.facts[0].title).toBe('Class A algorithm question');
    expect(generate).not.toHaveBeenCalled();
    await ask('question_summary',f.lecturer).expect(200);
    expect(generate.mock.calls[0]![1]).toContain('Class A algorithm question');
    expect(generate.mock.calls[0]![1]).not.toMatch(/Class B|student@example.edu|join_code/);
    await context.api.post(`/api/v1/questions/${qa.body.id}/replies`).auth(f.lecturer,{ type: 'bearer' }).send({ body: 'Instructor reply.' }).expect(201);
    expect((await ask('recent_question_replies').expect(200)).body.facts).toHaveLength(1);
    await context.api.patch(`${base}/students/${f.studentId}`).auth(f.lecturer,{ type: 'bearer' }).send({ status: 'removed' }).expect(200);
    await ask('latest_announcements').expect(404);
    expect((await ask('course_engagement',f.lecturer).expect(200)).body.facts[0].detail).toBe('No active students; rate unavailable');
    const history = await context.api.get('/api/v1/assistant/history').auth(f.student,{ type: 'bearer' }).expect(200);
    expect(history.body.flatMap((row: { response: { facts: { url: string | null }[] } }) => row.response.facts).every((fact: { url: string | null }) => fact.url === null)).toBe(true);
  }));

  test('history stays self-scoped and bounded; inferred structured requests do not spend the generation budget', () => isolated(async context => {
    const f = await fixture(context), settings = context.app.get(Configuration).value;
    const ask = (question: string) => context.api.post('/api/v1/assistant/query').auth(f.student,{ type: 'bearer' }).send({ question });
    for (let index=0;index<22;index++) await ask(`Show my saved resources ${index}`).expect(200);
    const history = await context.api.get('/api/v1/assistant/history').auth(f.student,{ type: 'bearer' }).expect(200);
    expect(history.body).toHaveLength(20); expect(history.body[0].question).toBe('Show my saved resources 21');
    expect(await context.database.assistant_exchanges.count({ where: { user_id: f.studentId } })).toBe(20);
    expect((await context.api.get('/api/v1/assistant/history').auth(f.lecturer,{ type: 'bearer' }).expect(200)).body).toEqual([]);
    const path = `/api/v1/assistant/history/${history.body[0].id}`;
    await context.api.delete(path).auth(f.lecturer,{ type: 'bearer' }).expect(404);
    await context.api.delete(path).auth(f.student,{ type: 'bearer' }).expect(204);
    settings.rateLimitEnabled = true; settings.aiRateLimitRequests = 1; context.app.get(ProcessLimiter).clear();
    await ask('Explain algorithms').expect(200);
    const limited = await ask('Explain algorithms').expect(429); expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await ask("What haven't I viewed yet?").expect(200)).body.response_type).toBe('structured');
    await context.api.post('/api/v1/assistant/query').auth(f.student,{ type: 'bearer' }).send({ question: 'x',user_id: 1 }).expect(422);
  }));
});
