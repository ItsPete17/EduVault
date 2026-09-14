import { z } from 'zod';
import { pageQuery, queryBoolean } from '../common/validation';

export const adminQuery = pageQuery.extend({ role: z.enum(['student', 'lecturer', 'admin']).optional(), is_active: queryBoolean.optional(), sort: z.enum(['newest', 'name']).default('newest') });
export const adminUpdate = z.strictObject({ role: z.enum(['student', 'lecturer']).optional(), is_active: z.boolean().optional() }).refine(value => Object.keys(value).length > 0, 'Provide role or is_active with a non-null value');
export const lecturerQuery = pageQuery.extend({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional() });
export const lecturerInput = z.strictObject({
  reason: z.string().min(20).max(2000).transform(value => value.trim()).refine(value => value.length >= 20, 'Explain your request in at least 20 characters'),
  department: z.string().max(120).transform(value => value.trim()).nullable().optional(),
  staff_identifier: z.string().max(80).transform(value => value.trim()).nullable().optional(),
});
export const lecturerReview = z.strictObject({ decision: z.enum(['approved', 'rejected']),
  reason: z.string().min(10).max(1000).transform(value => value.trim()).refine(value => value.length >= 10, 'Provide at least 10 characters of feedback').nullable().optional() });
export type AdminQuery = z.infer<typeof adminQuery>;
export type AdminUpdate = z.infer<typeof adminUpdate>;
export type LecturerQuery = z.infer<typeof lecturerQuery>;
export type LecturerInput = z.infer<typeof lecturerInput>;
export type LecturerReview = z.infer<typeof lecturerReview>;
