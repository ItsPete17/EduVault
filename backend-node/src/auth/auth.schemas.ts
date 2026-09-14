import { z } from 'zod';
import { cleanText, queryBoolean } from '../common/validation';
import { codePointLength, trimText, unicodeString } from '../common/text';
import { emailSchema } from '../common/email';

export const email = emailSchema;
export const password = z.string().superRefine((value,context) => {
  const length = codePointLength(value);
  const message = !trimText(value) || value.includes('\0') ? 'Password must be a non-empty passphrase without null characters'
    : length < 8 ? 'Password must be at least 8 characters' : length > 128 ? 'Password must be at most 128 characters' : undefined;
  if (message) context.addIssue({ code: 'custom',message });
}).meta({ minLength: 8,maxLength: 128,format: 'password',writeOnly: true });
export const fullName = unicodeString(2,120).transform(cleanText).refine(value => codePointLength(value) >= 2, 'Full name must be at least 2 characters');
export const registration = z.strictObject({ full_name: fullName, email, password });
export const login = z.object({ username: z.string(), password: z.string(), remember_me: queryBoolean.default(false), grant_type: z.literal('password').optional(), scope: z.string().optional(), client_id: z.string().optional(), client_secret: z.string().optional() });
export const emailInput = z.strictObject({ email });
export const tokenInput = z.strictObject({ token: z.string().min(20).max(200) });
export const resetInput = tokenInput.extend({ new_password: password });
export const profileInput = z.strictObject({ full_name: fullName });
export const passwordInput = z.strictObject({ current_password: unicodeString(1,128), new_password: password });
export const reauthenticateInput = z.strictObject({ current_password: unicodeString(0,128).nullable().optional() });
export type Registration = z.infer<typeof registration>;
export type Login = z.infer<typeof login>;
