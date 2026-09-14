import { z } from 'zod';
import { cleanText } from '../common/validation';

const name = (maximum: number) => z.string().min(2).max(maximum).transform(cleanText).refine(value => value.length >= 2, 'Name must contain at least 2 characters');
const description = z.string().max(2000).transform(value => value.trim() || null).nullable().optional();
const slug = z.string().min(2).max(120).transform(value => value.trim().toLowerCase()).refine(value => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value), 'Slug must contain lowercase letters, numbers, and single hyphens');
const code = z.string().min(2).max(30).transform(value => value.trim().toUpperCase()).refine(value => /^[A-Z][A-Z0-9-]{1,29}$/.test(value), 'Code must start with a letter and contain only letters, numbers, or hyphens');
export const categoryCreate = z.strictObject({ name: name(100), slug: slug.nullable().optional(), description });
export const categoryUpdate = z.strictObject({ name: name(100).optional(), slug: slug.optional(), description }).refine(value => Object.keys(value).length > 0, 'At least one field must be provided');
export const subjectCreate = z.strictObject({ name: name(150), code, description });
export const subjectUpdate = z.strictObject({ name: name(150).optional(), code: code.optional(), description }).refine(value => Object.keys(value).length > 0, 'At least one field must be provided');
export type CategoryCreate = z.infer<typeof categoryCreate>;
export type CategoryUpdate = z.infer<typeof categoryUpdate>;
export type SubjectCreate = z.infer<typeof subjectCreate>;
export type SubjectUpdate = z.infer<typeof subjectUpdate>;
