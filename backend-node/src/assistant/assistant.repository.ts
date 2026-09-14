import { Actor } from '../auth/auth.guard';
import { Database, Prisma } from '../database/database.module';
import { courseAccess, resourceAccess } from '../resources/access.policy';
import { AssistantQuery, Intent } from './assistant.schemas';

type Question = { id: number; resource_id: number; course_id: number | null; title: string; body: string; status: string };
type Chunk = { id: number; text: string; source_locator: string; resource_id: number; title: string; file_id: number; original_filename: string };
type Material = { id: number; title: string; approved_at: Date; course_title: string | null; viewed: boolean; downloaded: boolean };
type Engagement = { course_id: number; course_title: string; resource_id: number; title: string; students: bigint; viewers: bigint;
  downloaders: bigint; rate: number | null; resources: bigint };

// Each query authorizes in SQL before ranking/limiting. Uploaded text cannot
// alter these predicates or supply identifiers, SQL, or provider tools.
export class AssistantRepository {
  constructor(private readonly database: Database, private readonly user: Actor, private readonly query: AssistantQuery) {}
  private courses(): Prisma.Sql {
    return Prisma.sql`SELECT c.id FROM courses c WHERE c.status='active' AND ${courseAccess(this.user)}
      ${this.query.course_id ? Prisma.sql`AND c.id=${this.query.course_id}` : Prisma.empty}`;
  }
  private resourcesPolicy(personal = false): Prisma.Sql {
    const { user,query } = this;
    return Prisma.sql`${resourceAccess(user,true)}
      ${user.role === 'lecturer' ? Prisma.sql`AND (r.uploader_id=${user.id} OR EXISTS(SELECT 1 FROM resource_courses rc
        WHERE rc.resource_id=r.id AND ${courseAccess(user,Prisma.sql`rc.course_id`)}))` : Prisma.empty}
      ${query.resource_id ? Prisma.sql`AND r.id=${query.resource_id}` : Prisma.empty}
      ${query.course_id ? Prisma.sql`AND EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=${query.course_id})`
        : personal ? Prisma.sql`AND (r.visibility='public' OR EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id IN (${this.courses()})))` : Prisma.empty}`;
  }
  async chunks(terms: string, limit: number, overview: boolean): Promise<Chunk[]> {
    return this.database.$queryRaw<Chunk[]>`SELECT ch.id,ch.text,ch.source_locator,r.id AS resource_id,r.title,f.id AS file_id,f.original_filename
      FROM resource_knowledge_chunks ch JOIN resource_knowledge_documents d ON d.id=ch.knowledge_document_id
      JOIN resource_files f ON f.id=d.resource_file_id JOIN resources r ON r.id=f.resource_id
      WHERE ${this.resourcesPolicy()} AND d.status='ready'
      ${overview ? Prisma.empty : Prisma.sql`AND ch.search_vector @@ websearch_to_tsquery('simple',${terms})`}
      ORDER BY ${overview ? Prisma.sql`r.approved_at DESC` : Prisma.sql`ts_rank_cd(ch.search_vector,websearch_to_tsquery('simple',${terms})) DESC`},r.id,ch.chunk_index LIMIT ${limit}`;
  }
  async resources(intent: Intent, limit = 12): Promise<Material[]> {
    const viewed = Prisma.sql`EXISTS(SELECT 1 FROM resource_view_history v WHERE v.resource_id=r.id AND v.user_id=${this.user.id})`;
    const downloaded = Prisma.sql`EXISTS(SELECT 1 FROM download_history d WHERE d.resource_id=r.id AND d.user_id=${this.user.id})`;
    return this.database.$queryRaw<Material[]>`SELECT r.id,r.title,r.approved_at,${viewed} AS viewed,${downloaded} AS downloaded,
      (SELECT c.title FROM courses c JOIN resource_courses rc ON rc.course_id=c.id WHERE rc.resource_id=r.id AND c.id IN (${this.courses()}) ORDER BY c.id LIMIT 1) AS course_title
      FROM resources r WHERE ${this.resourcesPolicy(true)}
      ${intent === 'unviewed_resources' ? Prisma.sql`AND NOT ${viewed}` : Prisma.empty}
      ${intent === 'undownloaded_resources' ? Prisma.sql`AND NOT ${downloaded} AND EXISTS(SELECT 1 FROM resource_files f WHERE f.resource_id=r.id)` : Prisma.empty}
      ${intent === 'saved_resources' ? Prisma.sql`AND EXISTS(SELECT 1 FROM saved_resources s WHERE s.resource_id=r.id AND s.user_id=${this.user.id})` : Prisma.empty}
      ${intent === 'recent_resources' ? Prisma.sql`AND r.approved_at >= now()-interval '7 days'` : Prisma.empty}
      ORDER BY ${intent === 'study_recommendations' ? Prisma.sql`${viewed} ASC,` : Prisma.empty}r.approved_at DESC,r.id DESC LIMIT ${limit}`;
  }
  async announcements() {
    return this.database.$queryRaw<{ id: number; course_id: number; title: string; body: string }[]>`SELECT id,course_id,title,body FROM course_announcements
      WHERE course_id IN (${this.courses()}) AND NOT is_archived ORDER BY is_pinned DESC,created_at DESC,id DESC LIMIT 12`;
  }
  async questions(intent: Intent): Promise<Question[]> {
    return this.database.$queryRaw<Question[]>`SELECT q.id,q.resource_id,q.course_id,q.title,q.body,q.status FROM resource_questions q JOIN resources r ON r.id=q.resource_id
      WHERE ${this.resourcesPolicy()} AND NOT q.is_hidden
        AND ((r.visibility='public' AND q.course_id IS NULL) OR (r.visibility='course' AND q.course_id IN (${this.courses()})
          AND EXISTS(SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND rc.course_id=q.course_id)))
        ${this.query.course_id ? Prisma.sql`AND q.course_id=${this.query.course_id}` : Prisma.empty}
        ${intent === 'unanswered_questions' ? Prisma.sql`AND q.status='open' AND NOT EXISTS(SELECT 1 FROM resource_question_replies reply WHERE reply.question_id=q.id AND NOT reply.is_hidden)` : Prisma.empty}
        ${intent === 'recent_question_replies' ? Prisma.sql`AND q.author_id=${this.user.id} AND EXISTS(SELECT 1 FROM resource_question_replies reply JOIN users u ON u.id=reply.author_id
          WHERE reply.question_id=q.id AND NOT reply.is_hidden AND u.is_active AND (u.role='admin' OR (u.role='lecturer' AND
          ((q.course_id IS NULL AND r.uploader_id=u.id) OR EXISTS(SELECT 1 FROM course_instructors ci WHERE ci.course_id=q.course_id AND ci.user_id=u.id AND ci.is_active)))))` : Prisma.empty}
      ORDER BY q.created_at DESC,q.id DESC LIMIT 12`;
  }
  async engagement(intent: Intent): Promise<Engagement[]> {
    const cohort = Prisma.sql`SELECT DISTINCT ce.user_id FROM course_enrollments ce JOIN users u ON u.id=ce.user_id
      WHERE ce.course_id=c.id AND ce.status='active' AND u.is_active AND u.role='student'`;
    const rows = Prisma.sql`SELECT c.id AS course_id,c.title AS course_title,r.id AS resource_id,r.title,
      (SELECT count(*) FROM (${cohort}) cohort) AS students,
      (SELECT count(DISTINCT v.user_id) FROM resource_view_history v WHERE v.resource_id=r.id AND v.user_id IN (${cohort})) AS viewers,
      (SELECT count(DISTINCT d.user_id) FROM download_history d WHERE d.resource_id=r.id AND d.user_id IN (${cohort})) AS downloaders
      FROM courses c JOIN resource_courses rc ON rc.course_id=c.id JOIN resources r ON r.id=rc.resource_id
      WHERE c.id IN (${this.courses()}) AND ${this.resourcesPolicy()}`;
    if (intent === 'course_engagement') return this.database.$queryRaw<Engagement[]>`WITH eligible AS (${rows}) SELECT course_id,course_title,
      (sum(viewers)::double precision/nullif(sum(students),0))::double precision AS rate,count(*) AS resources
      FROM eligible GROUP BY course_id,course_title ORDER BY rate ASC NULLS LAST,course_id LIMIT 12`;
    const count = intent === 'low_view_resources' ? Prisma.sql`viewers` : Prisma.sql`downloaders`;
    return this.database.$queryRaw<Engagement[]>`WITH eligible AS (${rows}) SELECT * FROM eligible WHERE students>0 AND ${count}*2<students
      ORDER BY ${count}::double precision/students,resource_id LIMIT 12`;
  }
}
