import { comparable, differential, HttpInput, HttpOutput } from './support/differential';

test('matches reference HTTP reads across anonymous, current, removed, inactive and privileged actors', () => differential(async pair => {
  const paths = ['/health','/ready','/auth/me','/auth/google/config','/account','/account/sessions','/account/lecturer-requests',
    '/admin/lecturer-requests','/admin/users','/admin/users/1','/admin/users/3/security',
    '/categories','/categories/1','/subjects','/subjects/1','/academic-terms','/courses','/courses/summary','/courses/attention',
    '/courses/announcements','/courses/1','/courses/2','/courses/1/students','/courses/1/announcements','/courses/1/questions',
    '/courses/1/schedules','/courses/1/schedule?start_date=2026-08-01&end_date=2026-08-10','/courses/1/analytics','/courses/1/analytics/resources','/courses/1/resources/1/engagement',
    '/resources','/resources/mine','/resources/manage','/resources/stats','/resources/review-queue','/resources/file-policy',
    '/resources/1','/resources/2','/resources/3','/resources/4','/resources/1/files','/resources/1/reviews',
    '/resources/1/questions?course_id=1','/questions/1/replies','/resources/1/files/1/knowledge','/resources/1/files/2/progress',
    '/notifications','/notifications/unread-count','/download-history','/view-history','/saved-resources','/saved-resources/status?resource_ids=1&resource_ids=4',
    '/analytics/me','/analytics/lecturer','/analytics/admin','/assistant/capabilities','/assistant/history'];
  const failures: string[] = [];
  for (const actor of ['anonymous','student','lecturer','admin','removed','inactive']) {
    for (const path of paths) {
      const headers: Record<string,string> = { 'X-Request-ID': 'phase13-differential' };
      if (pair.tokens[actor]) headers.Authorization = 'Bearer '+pair.tokens[actor];
      const input = { method: 'GET' as const,path: '/api/v1'+path,headers };
      const reference = await pair.reference(input), candidate = await pair.candidate(input);
      try { expect(comparable(candidate,pair.started)).toEqual(comparable(reference,pair.started)); }
      catch (error) { failures.push(actor+' '+path+'\n'+(error instanceof Error ? error.message : 'Mismatch')); }
    }
  }
  if (failures.length) throw new Error(`${failures.length} HTTP comparisons failed:\n`+failures.slice(0,30).join('\n\n'));
  const legacy = { method: 'GET' as const,path: '/api/v1/account',headers: { Authorization: 'Bearer '+pair.tokens.unverified,'X-Request-ID': 'phase13-differential' } };
  const reference = await pair.reference(legacy), candidate = await pair.candidate(legacy);
  expect(reference.status).not.toBe(200);
  expect(candidate.status).toBe(200);
}),240000);

test('matches reference validation, form authentication and transactional metadata writes', () => differential(async pair => {
  const cases: { actor?: string; method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; body?: unknown; form?: string; status?: number }[] = [
    { method: 'POST',path: '/auth/register',body: {} },
    { method: 'POST',path: '/auth/register',body: { full_name: 'Valid Student',email: 'valid@example.edu',password: 'Valid fixture password',role: 'admin' } },
    { method: 'POST',path: '/auth/register',body: { full_name: 'A',email: 'valid@example.edu',password: 'Valid fixture password' } },
    { method: 'POST',path: '/auth/register',body: { full_name: '  ',email: 'valid@example.edu',password: 'Valid fixture password' } },
    { method: 'POST',path: '/auth/login',body: { username: 'historical.student@example.edu',password: 'Historical fixture password' } },
    { method: 'POST',path: '/auth/login',form: 'username=unknown%40example.edu&password=wrong' },
    { method: 'POST',path: '/auth/login',form: 'username=&password=' },
    { method: 'POST',path: '/auth/login',form: 'username=unknown%40example.edu&password=wrong&grant_type=' },
    { actor: 'student',method: 'POST',path: '/categories',body: { name: 'A category',slug: 'a-category' } },
    { actor: 'admin',method: 'POST',path: '/categories',body: { name: 'A category',slug: 'a-category' },status: 201 },
    { actor: 'admin',method: 'POST',path: '/categories',body: { name: 'A category',slug: 'a-category' },status: 409 },
    { actor: 'admin',method: 'PATCH',path: '/categories/2',body: { name: 'Renamed category',description: 'Preserved test description' } },
    { actor: 'admin',method: 'GET',path: '/categories/2',status: 200 },
    { actor: 'student',method: 'POST',path: '/resources',body: { title: 'New resource',description: 'Valid resource description',category_id: 1,subject_id: 1 } },
    { actor: 'lecturer',method: 'POST',path: '/resources',body: { title: 'New resource',description: 'Valid resource description',category_id: 1,subject_id: 1 },status: 201 },
    { actor: 'student',method: 'GET',path: '/resources/5',status: 404 },
    { actor: 'admin',method: 'POST',path: '/resources/5/review',body: { decision: 'approved' } },
    { actor: 'lecturer',method: 'PATCH',path: '/resources/5',body: { title: 'Updated resource' },status: 200 },
    { actor: 'lecturer',method: 'DELETE',path: '/resources/5',status: 204 },
    { actor: 'lecturer',method: 'GET',path: '/resources/5',status: 200 },
    { actor: 'student',method: 'POST',path: '/saved-resources/1' },
    { actor: 'student',method: 'POST',path: '/saved-resources/2',status: 404 },
    { actor: 'student',method: 'DELETE',path: '/saved-resources/1',status: 204 },
    { actor: 'student',method: 'POST',path: '/saved-resources/1',status: 201 },
    { actor: 'student',method: 'POST',path: '/resources/1/views',status: 200 },
    { actor: 'student',method: 'POST',path: '/resources/1/views',status: 200 },
    { method: 'POST',path: '/nonexistent',status: 404 },
    { method: 'POST',path: '/health',status: 405 },
    { actor: 'student',method: 'GET',path: '/view-history' },
  ];
  const failures: string[] = [];
  for (const item of cases) {
    const headers: Record<string,string> = { 'X-Request-ID': 'phase13-differential' };
    if (item.actor) headers.Authorization = 'Bearer '+pair.tokens[item.actor];
    const serialized = item.form ?? (item.body === undefined ? undefined : JSON.stringify(item.body));
    if (serialized !== undefined) headers['Content-Type'] = item.form === undefined ? 'application/json' : 'application/x-www-form-urlencoded';
    const input = { method: item.method,path: '/api/v1'+item.path,headers,body: serialized === undefined ? undefined : Buffer.from(serialized).toString('base64') };
    const reference = await pair.reference(input), candidate = await pair.candidate(input);
    try {
      if (reference.status === 500) throw new Error('Unexpected reference failure: '+JSON.stringify(reference.diagnostic));
      if (item.status !== undefined) expect(reference.status).toBe(item.status);
      // An unexpected successful login would contain credentials: report only the
      // status mismatch, not a token-bearing response diff.
      if (item.path === '/auth/login') expect(candidate.status).toBe(reference.status);
      expect(comparable(candidate,pair.started)).toEqual(comparable(reference,pair.started));
    } catch (error) { failures.push((item.actor ?? 'anonymous')+' '+item.method+' '+item.path+'\n'+(error instanceof Error ? error.message : 'Mismatch')); }
  }
  if (failures.length) throw new Error(`${failures.length} write/validation comparisons failed:\n`+failures.join('\n\n'));
  const registrationBody = Buffer.from(JSON.stringify({ full_name: 'Immediate Student',email: 'immediate@example.edu',password: 'Valid fixture password' })).toString('base64');
  const registration = { method: 'POST' as const,path: '/api/v1/auth/register',headers: { 'Content-Type': 'application/json','X-Request-ID': 'phase13-differential' },body: registrationBody };
  const currentRegistration = await pair.candidate(registration);
  expect(currentRegistration.status).toBe(201);
  const currentUser = JSON.parse(Buffer.from(currentRegistration.body,'base64').toString()) as { email_verified_at: string | null; role: string };
  expect(currentUser.email_verified_at).toEqual(expect.any(String)); expect(currentUser.role).toBe('student');
  const loginBody = Buffer.from('username=immediate%40example.edu&password=Valid+fixture+password').toString('base64');
  const immediateLogin = { method: 'POST' as const,path: '/api/v1/auth/login',headers: { 'Content-Type': 'application/x-www-form-urlencoded','X-Request-ID': 'phase13-differential' },body: loginBody };
  expect((await pair.candidate(immediateLogin)).status).toBe(200);
}),180000);

test('matches exact private bytes and ranges with media credentials issued by either runtime', () => differential(async pair => {
  const headers = { Authorization: 'Bearer '+pair.tokens.student,Origin: 'http://127.0.0.1:5173','X-Request-ID': 'phase13-differential' };
  const base = '/api/v1/resources/1/files/2';
  const cookie = (response: HttpOutput): string => {
    const value: unknown = response.headers['set-cookie'];
    return String(Array.isArray(value) ? value[0] : value).split(';')[0]!;
  };
  const compare = async (input: HttpInput,status: number) => {
    const reference = await pair.reference(input), candidate = await pair.candidate(input);
    // Assert statuses before comparing bodies: a protocol regression must never
    // print a token-bearing response through Jest's object diff.
    expect(reference.status).toBe(status); expect(candidate.status).toBe(status);
    expect(comparable(candidate,pair.started)).toEqual(comparable(reference,pair.started));
    return { reference,candidate };
  };
  const issued = await compare({ method: 'POST',path: base+'/stream-session',headers },200);
  for (const credential of [cookie(issued.reference),cookie(issued.candidate)]) {
    for (const [range,status] of [[undefined,200],['bytes=0-7',206],['bytes=8-',206],['bytes=-5',206],['bytes=0-9999',206],['bytes=9999-',416],['bytes=0-1,3-4',416]] as const) {
      await compare({ method: 'GET',path: base+'/stream',headers: { Cookie: credential,'X-Request-ID': 'phase13-differential',...(range ? { Range: range } : {}) } },status);
    }
  }
  const before = await compare({ method: 'GET',path: '/api/v1/download-history',headers },200);
  expect(JSON.parse(Buffer.from(before.reference.body,'base64').toString()).total).toBe(2);
  await compare({ method: 'GET',path: '/api/v1/resources/1/files/1/download',headers },200);
  const after = await compare({ method: 'GET',path: '/api/v1/download-history',headers },200);
  expect(JSON.parse(Buffer.from(after.reference.body,'base64').toString()).total).toBe(3);
  await compare({ method: 'PATCH',path: '/api/v1/courses/1/students/1',headers: { ...headers,Authorization: 'Bearer '+pair.tokens.lecturer,'Content-Type': 'application/json' },body: Buffer.from(JSON.stringify({ status: 'removed' })).toString('base64') },200);
  await compare({ method: 'GET',path: base+'/stream',headers: { Cookie: cookie(issued.reference),'X-Request-ID': 'phase13-differential' } },404);
  await compare({ method: 'GET',path: '/api/v1/download-history',headers },200);
}),180000);
