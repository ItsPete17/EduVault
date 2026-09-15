import { registered, login, passphrase, Context } from './context';
export const pdf = Buffer.from('%PDF-1.7\nDisposable migration fixture\n%%EOF');
export async function fixture(context: Context) {
  const studentId = await registered(context);
  const student = (await login(context)).body.access_token as string;
  const password = (await context.database.users.findUniqueOrThrow({ where: { id: studentId } })).hashed_password;
  const tokens: string[] = [];
  const ids: number[] = [];
  for (const role of ['lecturer', 'admin'] as const) {
    const actor = await context.database.users.create({ data: { full_name: role, email: `${role}@example.edu`, role, hashed_password: password, email_verified_at: new Date() } });
    ids.push(actor.id);
    tokens.push((await context.api.post('/api/v1/auth/login').type('form').send({ username: actor.email, password: passphrase }).expect(200)).body.access_token as string);
  }
  const [lecturer, admin] = tokens as [string, string];
  const category = await context.database.categories.create({ data: { name: 'Files', slug: 'files' } });
  const subject = await context.database.subjects.create({ data: { name: 'Computer science', code: 'CS' } });
  const input = { title: 'Original approved title', category_id: category.id, subject_id: subject.id };
  const created = await context.api.post('/api/v1/resources').auth(lecturer, { type: 'bearer' }).send(input).expect(201);
  const id = created.body.id as number;
  const base = `/api/v1/resources/${id}`;
  const upload = (buffer: Buffer = pdf, filename = 'Lecture.pdf', contentType = 'application/pdf') => context.api.post(`${base}/files`).auth(lecturer, { type: 'bearer' }).attach('file', buffer, { filename, contentType }).timeout(10000);
  const approve = async () => context.api.post(`${base}/review`).auth(admin, { type: 'bearer' }).send({ decision: 'approved' }).expect(200);
  return { student, studentId, lecturer, lecturerId: ids[0]!, admin, id, base, upload, approve, subject, input };
}
