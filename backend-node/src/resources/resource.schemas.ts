import { z } from 'zod';
import { cleanText, pageQuery, positiveId } from '../common/validation';

export const resourceStatus = z.enum(['pending', 'approved', 'rejected', 'archived']);
export const resourceSort = z.enum(['newest', 'oldest', 'title_asc', 'title_desc']);
export const visibility = z.enum(['public', 'course']);
const title = z.string().min(3).max(220).transform(cleanText).refine(value => value.length >= 3, 'Title must contain at least 3 characters');
const description = z.string().max(5000).transform(value => value.trim() || null).nullable().optional();
export const resourceCreate = z.strictObject({ title, description, category_id: positiveId, subject_id: positiveId,
  visibility: visibility.default('public'), course_ids: z.array(positiveId).max(50).default([]) })
  .refine(value => (value.visibility === 'course') === Boolean(value.course_ids.length), 'Course-only resources require course associations; public resources do not');
export const resourceUpdate = z.strictObject({ title: title.optional(), description, category_id: positiveId.optional(), subject_id: positiveId.optional(),
  visibility: visibility.optional(), course_ids: z.array(positiveId).max(50).optional() }).refine(value => Object.keys(value).length > 0, 'At least one field must be provided');
export const resourceQuery = pageQuery.extend({ size: z.coerce.number().int().min(1).max(100).default(12), category_id: positiveId.optional(), subject_id: positiveId.optional(), sort: resourceSort.default('newest') });
export const publicResourceQuery = resourceQuery.extend({ course_id: positiveId.optional(), visibility: visibility.optional() });
export const ownedResourceQuery = resourceQuery.extend({ status: resourceStatus.optional() });
export const managedResourceQuery = ownedResourceQuery.extend({ size: z.coerce.number().int().min(1).max(100).default(20) });
export const reviewQueueQuery = resourceQuery.extend({ uploader_id: positiveId.optional() });
export const reviewInput = z.strictObject({ decision: z.enum(['approved', 'rejected']), reason: z.string().max(1000).transform(value => cleanText(value) || null).nullable().optional() });
export type ResourceCreate = z.infer<typeof resourceCreate>;
export type ResourceUpdate = z.infer<typeof resourceUpdate>;
export type ResourceQuery = z.infer<typeof resourceQuery> & { status?: z.infer<typeof resourceStatus>; visibility?: 'public' | 'course'; course_id?: number; uploader_id?: number };
