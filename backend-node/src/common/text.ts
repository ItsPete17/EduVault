import { z } from 'zod';
import { caseFold } from './unicode-casefold';

// Python str.strip/split whitespace differs from JavaScript \s (notably U+0085,
// the information separators, and U+FEFF). Account/name canonicalization must
// retain the reference semantics rather than depend on the JavaScript runtime.
// These explicit control ranges are the Python whitespace definition.
/* oxlint-disable no-control-regex */
const edgeWhitespace = /^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu;
const whitespace = /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/gu;
export const trimText = (value: string): string => value.replace(edgeWhitespace,'');
/* oxlint-enable no-control-regex */
export const normalizeSpacing = (value: string): string => trimText(value).replace(whitespace,' ');
export const normalizeEmail = (value: string): string => caseFold(trimText(value));
export const codePointLength = (value: string): number => [...value].length;

export function unicodeString(minimum: number, maximum: number) {
  return z.string().superRefine((value,context) => {
    const length = codePointLength(value);
    if (length < minimum) context.addIssue({ code: 'too_small',origin: 'string',minimum,inclusive: true });
    if (length > maximum) context.addIssue({ code: 'too_big',origin: 'string',maximum,inclusive: true });
  }).meta({ minLength: minimum,maxLength: maximum });
}
