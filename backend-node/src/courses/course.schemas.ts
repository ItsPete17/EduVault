import { z } from 'zod';
import { pageQuery, positiveId, queryBoolean } from '../common/validation';

export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}, 'A valid date is required');
const code = z.string().trim().min(2).max(30).regex(/^[A-Za-z0-9_-]+$/).transform(value => value.toUpperCase());
const section = z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9_-]+$/).transform(value => value.toUpperCase());
export const termInput = z.object({ name: z.string().trim().min(2).max(120), code, start_date: dateOnly, end_date: dateOnly,
  is_active: z.boolean().default(true) }).strict().refine(value => value.start_date < value.end_date, 'Term start date must be before end date');
export const courseInput = z.object({ subject_id: positiveId, academic_term_id: positiveId, code, section,
  title: z.string().trim().min(3).max(180), description: z.string().trim().max(5000).nullable().optional(),
  enrollment_mode: z.enum(['closed', 'open_with_code', 'approval_required']).default('closed') }).strict();
// An update must not inherit the create-only default for enrollment_mode.
export const courseUpdate = courseInput.omit({ enrollment_mode: true }).partial().extend({ enrollment_mode: z.enum(['closed', 'open_with_code', 'approval_required']).optional(),
  status: z.enum(['active', 'archived']).optional() }).strict().refine(value => Object.keys(value).length > 0, 'Provide at least one change');
export const courseQuery = pageQuery.extend({ academic_term_id: positiveId.optional(), subject_id: positiveId.optional(),
  instructor_id: positiveId.optional(), resource_id: positiveId.optional(), status: z.enum(['active', 'archived']).optional(), manage: queryBoolean.default(false) });
export const assignmentInput = z.object({ user_id: positiveId }).strict();
export const studentInput = z.object({ email: z.string().trim().min(3).max(320) }).strict();
export const joinInput = z.object({ join_code: z.string().trim().min(8).max(24).transform(value => value.replaceAll('-', '').toUpperCase()) }).strict();
export const enrollmentInput = z.object({ status: z.enum(['active', 'removed']) }).strict();
export const rosterQuery = pageQuery.extend({ status: z.enum(['pending', 'active', 'removed']).optional() });
export type CourseInput = z.infer<typeof courseInput>;
export type CourseUpdate = z.infer<typeof courseUpdate>;
export type CourseQuery = z.infer<typeof courseQuery>;
export type TermInput = z.infer<typeof termInput>;
export type RosterQuery = z.infer<typeof rosterQuery>;
