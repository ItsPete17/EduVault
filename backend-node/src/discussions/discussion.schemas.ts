import { z } from 'zod';
import { pageQuery, positiveId, queryBoolean } from '../common/validation';
export const questionEdit = z.object({ title: z.string().trim().min(3).max(180), body: z.string().trim().min(3).max(5000) }).strict();
export const questionInput = questionEdit.extend({ course_id: positiveId.nullable().default(null) });
export const replyInput = z.object({ body: z.string().trim().min(1).max(5000) }).strict();
export const moderationInput = z.object({ status: z.enum(['open','resolved']).optional(), is_pinned: z.boolean().optional(), is_hidden: z.boolean().optional() }).strict()
  .refine(value => Object.keys(value).length > 0, 'Provide a non-null moderation change');
export const questionQuery = pageQuery.extend({ course_id: positiveId.optional(), status: z.enum(['open','resolved']).optional(), unanswered: queryBoolean.default(false) });
export type QuestionInput = z.infer<typeof questionInput>;
export type QuestionEdit = z.infer<typeof questionEdit>;
export type QuestionQuery = z.infer<typeof questionQuery>;
export type ModerationInput = z.infer<typeof moderationInput>;
