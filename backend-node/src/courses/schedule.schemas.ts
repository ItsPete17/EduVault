import { z } from 'zod';
import { dateOnly } from './course.schemas';
export function wallTimeValue(value: string): number {
  const [hour, minute, second = '0'] = value.split(':');
  return (Number(hour)*3600 + Number(minute)*60 + Number(second))*1000000;
}

export const wallTime = z.string().trim().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/)
  .transform(value => value.length === 5 ? value + ':00' : value);
export const scheduleInput = z.object({ day_of_week: z.coerce.number().int().min(0).max(6), start_time: wallTime, end_time: wallTime,
  location: z.string().trim().min(1).max(180), effective_start_date: dateOnly, effective_end_date: dateOnly }).strict()
  .refine(value => wallTimeValue(value.start_time) < wallTimeValue(value.end_time) && value.effective_start_date <= value.effective_end_date, 'Schedule must have valid time and date ranges');
export const overrideInput = z.object({ date: dateOnly, status: z.enum(['cancelled','changed']),
  replacement_start_time: wallTime.nullable().default(null), replacement_end_time: wallTime.nullable().default(null),
  replacement_location: z.string().trim().min(1).max(180).nullable().default(null), note: z.string().trim().max(500).nullable().default(null) }).strict()
  .refine(value => (value.replacement_start_time === null) === (value.replacement_end_time === null)
    && (!value.replacement_start_time || wallTimeValue(value.replacement_start_time) < wallTimeValue(value.replacement_end_time!)), 'Provide a valid pair of local replacement times')
  .refine(value => value.status !== 'changed' || Boolean(value.replacement_start_time || value.replacement_location), 'A changed session needs a replacement time or location');
export const upcomingQuery = z.object({ start_date: dateOnly.optional(), days: z.coerce.number().int().min(1).max(31).default(7), limit: z.coerce.number().int().min(1).max(100).default(20) });
export const scheduleQuery = upcomingQuery.omit({ limit: true }).extend({ days: z.coerce.number().int().min(1).max(31).default(14) });
export type ScheduleInput = z.infer<typeof scheduleInput>;
export type OverrideInput = z.infer<typeof overrideInput>;
