import { Injectable } from '@nestjs/common';
import { Actor } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { courseAccess, resourceAccess } from '../resources/access.policy';
import { notFound } from '../common/errors';
import { AssistantResponse } from './assistant.schemas';

const linkIds = (url: string | null) => ({ resource: /^\/resources\/(\d+)/.exec(url ?? '')?.[1],
  course: /^\/classes\/(\d+)/.exec(url ?? '')?.[1] ?? /[?&]courseId=(\d+)/.exec(url ?? '')?.[1] });
@Injectable()
export class AssistantHistory {
  constructor(private readonly database: Database) {}
  async record(user: Actor, question: string, answer: AssistantResponse): Promise<void> {
    await this.database.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`;
      await tx.assistant_exchanges.create({ data: { user_id: user.id,question,response: answer as Prisma.InputJsonValue } });
      await tx.$executeRaw`DELETE FROM assistant_exchanges WHERE user_id=${user.id} AND id NOT IN
        (SELECT id FROM assistant_exchanges WHERE user_id=${user.id} ORDER BY created_at DESC,id DESC LIMIT 20)`;
    });
  }
  async list(user: Actor) {
    const rows = await this.database.assistant_exchanges.findMany({ where: { user_id: user.id },orderBy: [{ created_at: 'desc' },{ id: 'desc' }],take: 20 });
    const responses = rows.map(row => structuredClone(row.response) as unknown as AssistantResponse);
    const resources = new Set<number>(), courses = new Set<number>();
    for (const response of responses) for (const item of [...(response.facts ?? []),...(response.sources ?? [])]) {
      const ids = linkIds(item.url); if (ids.resource) resources.add(Number(ids.resource)); if (ids.course) courses.add(Number(ids.course));
    }
    const allowedResources = new Set(resources.size ? (await this.database.$queryRaw<{ id: number }[]>`SELECT r.id FROM resources r
      WHERE r.id IN (${Prisma.join([...resources])}) AND ${resourceAccess(user,true)}`).map(row => row.id) : []);
    const allowedCourses = new Set(courses.size ? (await this.database.$queryRaw<{ id: number }[]>`SELECT c.id FROM courses c
      WHERE c.id IN (${Prisma.join([...courses])}) AND ${courseAccess(user)}`).map(row => row.id) : []);
    for (const response of responses) for (const item of [...(response.facts ?? []),...(response.sources ?? [])]) {
      const ids = linkIds(item.url);
      if ((ids.resource && !allowedResources.has(Number(ids.resource))) || (ids.course && !allowedCourses.has(Number(ids.course)))) item.url = null;
      // Keep the original snapshot. Never refresh now-private metadata, and
      // never pass any historical response back into generation.
    }
    return rows.map((row,index) => ({ id: row.id,question: row.question,created_at: row.created_at,response: responses[index] }));
  }
  async remove(user: Actor, id: number): Promise<void> {
    if (!(await this.database.assistant_exchanges.deleteMany({ where: { id,user_id: user.id } })).count) throw notFound('Saved answer not found');
  }
}
