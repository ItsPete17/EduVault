import { Prisma } from '../database/database.module';
import { Actor } from '../auth/auth.guard';

// Only callers' static Prisma.sql column expressions may be passed here.
// Values, including user IDs, remain bound parameters throughout nested SQL.
export function courseAccess(user: Actor | undefined, courseId = Prisma.sql`c.id`): Prisma.Sql {
  if (!user?.is_active) return Prisma.sql`FALSE`;
  if (user.role === 'admin') return Prisma.sql`TRUE`;
  if (user.role === 'lecturer') return Prisma.sql`EXISTS (SELECT 1 FROM course_instructors ci WHERE ci.course_id=${courseId} AND ci.user_id=${user.id} AND ci.is_active)`;
  return Prisma.sql`EXISTS (SELECT 1 FROM course_enrollments ce WHERE ce.course_id=${courseId} AND ce.user_id=${user.id} AND ce.status='active')`;
}

// All resource metadata/content/history/saved/discussion/assistant queries share
// this SQL policy BEFORE ordering/ranking/limit. 'r' is the static resource alias.
export function resourceAccess(user: Actor | undefined, approvedOnly = false): Prisma.Sql {
  if (user?.is_active && user.role === 'admin') return approvedOnly ? Prisma.sql`r.status='approved'` : Prisma.sql`TRUE`;
  let audience = Prisma.sql`r.visibility='public'`;
  if (user?.is_active) {
    audience = Prisma.sql`(${audience} OR EXISTS (SELECT 1 FROM resource_courses rc WHERE rc.resource_id=r.id AND ${courseAccess(user, Prisma.sql`rc.course_id`)}))`;
    if (user.role === 'lecturer') {
      if (!approvedOnly) return Prisma.sql`(r.uploader_id=${user.id} OR (r.status='approved' AND ${audience}))`;
      audience = Prisma.sql`(${audience} OR r.uploader_id=${user.id})`;
    }
  }
  return Prisma.sql`(r.status='approved' AND (${audience}))`;
}
