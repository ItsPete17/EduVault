import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { Actor } from '../auth/auth.guard';
import { Configuration } from '../config/settings';
import { Database, Prisma, Transaction } from '../database/database.module';
import { conflict, notFound } from '../common/errors';
import { courseAccess } from '../resources/access.policy';
import { CourseRepository } from './course.repository';
import { lockedActor } from './course.service';
import { OverrideInput, ScheduleInput } from './schedule.schemas';

export type ScheduleRow = ScheduleInput & { id: number; course_id: number; is_active: boolean };
const columns = Prisma.sql`cs.id,cs.course_id,cs.day_of_week,cs.start_time::text,cs.end_time::text,cs.location,cs.effective_start_date::text,cs.effective_end_date::text,cs.is_active`;
type OverrideRow = OverrideInput & { id: number };
type UpcomingRule = ScheduleRow & { course_title: string; overrides: OverrideRow[] };
export type CourseSession = { schedule_id: number; course_id: number; course_title: string; date: string; starts_at: string; ends_at: string;
  timezone: string; location: string; status: 'scheduled' | 'changed' | 'cancelled'; note: string | null };

export function institutionalTime(date: string, time: string, zone: string): DateTime | null {
  const wall = `${date}T${time}`;
  const parsed = DateTime.fromISO(wall, { zone });
  // Luxon adjusts nonexistent local times; explicitly reject that adjustment.
  const naive = DateTime.fromISO(wall, { zone: 'UTC' });
  if (!parsed.isValid || parsed.toFormat('yyyy-MM-dd HH:mm:ss.SSS') !== naive.toFormat('yyyy-MM-dd HH:mm:ss.SSS')) return null;
  // Python ZoneInfo fold=0 chooses the earlier instant during an overlap.
  return parsed.getPossibleOffsets().sort((a,b) => a.toMillis()-b.toMillis())[0] ?? parsed;
}
const instantString = (date: string, time: string, resolved: DateTime) => `${date}T${time}${resolved.toFormat('ZZ')}`;

@Injectable()
export class ScheduleService {
  constructor(private readonly database: Database, private readonly courses: CourseRepository, private readonly configuration: Configuration) {}
  private async get(tx: Transaction, courseId: number, id: number): Promise<ScheduleRow> {
    const rows = await tx.$queryRaw<ScheduleRow[]>`SELECT ${columns} FROM course_schedules cs WHERE cs.course_id=${courseId} AND cs.id=${id}`;
    if (!rows[0]) throw notFound('Schedule not found');
    return rows[0];
  }
  async rules(user: Actor, courseId: number): Promise<ScheduleRow[]> {
    await this.courses.require(user, courseId);
    return this.database.$queryRaw<ScheduleRow[]>`SELECT ${columns} FROM course_schedules cs JOIN courses c ON c.id=cs.course_id
      WHERE c.id=${courseId} AND cs.is_active AND ${courseAccess(user)} ORDER BY cs.day_of_week,cs.start_time LIMIT 100`;
  }
  async save(user: Actor, courseId: number, data: ScheduleInput, id?: number): Promise<ScheduleRow> {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      const course = await this.courses.require(current, courseId, { manage: true, write: true }, tx);
      const term = await tx.academic_terms.findUniqueOrThrow({ where: { id: course.academic_term_id } });
      if (data.effective_start_date < term.start_date.toISOString().slice(0,10) || data.effective_end_date > term.end_date.toISOString().slice(0,10)) throw conflict('Schedule dates must stay within the academic term');
      if (id !== undefined) {
        await this.get(tx, courseId, id);
        const overrides = await tx.$queryRaw<{ date: string }[]>`SELECT date::text FROM course_schedule_overrides WHERE schedule_id=${id}`;
        if (overrides.some(row => row.date < data.effective_start_date || row.date > data.effective_end_date || DateTime.fromISO(row.date, { zone: 'UTC' }).weekday-1 !== data.day_of_week)) throw conflict('Existing overrides must still fall on this recurring schedule');
        await tx.$executeRaw`UPDATE course_schedules SET day_of_week=${data.day_of_week},start_time=${data.start_time}::time,end_time=${data.end_time}::time,
          location=${data.location},effective_start_date=${data.effective_start_date}::date,effective_end_date=${data.effective_end_date}::date,updated_at=now() WHERE id=${id}`;
      } else {
        if (await tx.course_schedules.count({ where: { course_id: courseId, is_active: true } }) >= 100) throw conflict('A class supports at most 100 active recurring schedule rules');
        const inserted = await tx.$queryRaw<{ id: number }[]>`INSERT INTO course_schedules(course_id,day_of_week,start_time,end_time,location,effective_start_date,effective_end_date)
          VALUES(${courseId},${data.day_of_week},${data.start_time}::time,${data.end_time}::time,${data.location},${data.effective_start_date}::date,${data.effective_end_date}::date) RETURNING id`;
        id = inserted[0]!.id;
      }
      return this.get(tx, courseId, id);
    });
  }
  async remove(user: Actor, courseId: number, id: number): Promise<void> {
    await this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      await this.courses.require(current, courseId, { manage: true, write: true }, tx);
      await this.get(tx, courseId, id);
      await tx.course_schedules.update({ where: { id }, data: { is_active: false, updated_at: new Date() } });
    });
  }
  async override(user: Actor, courseId: number, id: number, data: OverrideInput) {
    return this.database.$transaction(async tx => {
      const { current } = await lockedActor(tx, user);
      await this.courses.require(current, courseId, { manage: true, write: true }, tx);
      const rule = await this.get(tx, courseId, id);
      if (!rule.is_active) throw notFound('Schedule not found');
      if (data.date < rule.effective_start_date || data.date > rule.effective_end_date || DateTime.fromISO(data.date, { zone: 'UTC' }).weekday-1 !== rule.day_of_week) throw conflict('An override must match an occurrence of this schedule');
      const result = await tx.$queryRaw<{ id: number; date: string; status: string }[]>`INSERT INTO course_schedule_overrides(schedule_id,date,status,replacement_start_time,replacement_end_time,replacement_location,note)
        VALUES(${id},${data.date}::date,${data.status},${data.replacement_start_time}::time,${data.replacement_end_time}::time,${data.replacement_location},${data.note})
        ON CONFLICT(schedule_id,date) DO UPDATE SET status=EXCLUDED.status,replacement_start_time=EXCLUDED.replacement_start_time,replacement_end_time=EXCLUDED.replacement_end_time,
          replacement_location=EXCLUDED.replacement_location,note=EXCLUDED.note,updated_at=now() RETURNING id,date::text,status`;
      return result[0]!;
    });
  }
  async upcoming(user: Actor, options: { start_date?: string; days?: number; course_id?: number; limit?: number; active_only?: boolean } = {}): Promise<CourseSession[]> {
    const { course_id: courseId, start_date: supplied, days = 7, limit = 100, active_only: activeOnly = false } = options;
    if (courseId !== undefined) await this.courses.require(user, courseId);
    const zone = this.configuration.value.appTimezone, now = DateTime.now().setZone(zone);
    const start = supplied ?? now.toISODate()!, end = DateTime.fromISO(start, { zone: 'UTC' }).plus({ days: days-1 }).toISODate()!;
    const rules = await this.database.$queryRaw<UpcomingRule[]>`SELECT ${columns},c.title AS course_title,
      COALESCE((SELECT json_agg(json_build_object('id',o.id,'date',o.date,'status',o.status,'replacement_start_time',o.replacement_start_time,'replacement_end_time',o.replacement_end_time,
        'replacement_location',o.replacement_location,'note',o.note)) FROM course_schedule_overrides o WHERE o.schedule_id=cs.id AND o.date BETWEEN ${start}::date AND ${end}::date),'[]'::json) AS overrides
      FROM course_schedules cs JOIN courses c ON c.id=cs.course_id JOIN academic_terms t ON t.id=c.academic_term_id
      WHERE cs.is_active AND cs.effective_start_date<=${end}::date AND cs.effective_end_date>=${start}::date AND ${courseAccess(user)}
        ${courseId === undefined ? Prisma.sql`AND c.status='active'` : Prisma.sql`AND c.id=${courseId}`}
        ${activeOnly ? Prisma.sql`AND c.status='active' AND t.is_active` : Prisma.empty} ORDER BY cs.id LIMIT 501`;
    if (rules.length > 500) throw conflict('Narrow the schedule window or choose one class');
    const sessions: { session: CourseSession; milliseconds: number }[] = [];
    for (const rule of rules) {
      let date = DateTime.fromISO(start > rule.effective_start_date ? start : rule.effective_start_date, { zone: 'UTC' });
      date = date.plus({ days: (rule.day_of_week - (date.weekday-1) + 7) % 7 });
      const last = end < rule.effective_end_date ? end : rule.effective_end_date;
      for (; date.toISODate()! <= last; date = date.plus({ days: 7 })) {
        const day = date.toISODate()!, override = rule.overrides.find(row => row.date === day);
        const begin = override?.replacement_start_time ?? rule.start_time, finish = override?.replacement_end_time ?? rule.end_time;
        const starts = institutionalTime(day, begin, zone), ends = institutionalTime(day, finish, zone);
        if (!starts || !ends || (!supplied && ends.toMillis() < now.toMillis())) continue;
        sessions.push({ milliseconds: starts.toMillis(), session: { schedule_id: rule.id, course_id: rule.course_id, course_title: rule.course_title, date: day,
          starts_at: instantString(day, begin, starts), ends_at: instantString(day, finish, ends), timezone: zone,
          location: override?.replacement_location || rule.location, status: override?.status ?? 'scheduled', note: override?.note ?? null } });
      }
    }
    return sessions.sort((a,b) => a.milliseconds-b.milliseconds || a.session.course_id-b.session.course_id || a.session.schedule_id-b.session.schedule_id).slice(0,limit).map(row => row.session);
  }
}
