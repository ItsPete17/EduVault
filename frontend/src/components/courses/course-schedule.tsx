import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { ClassSession, Course, Schedule } from '@/types/course'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, panelClass } from './course-ui'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
function time(value: string, timezone: string) { return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(new Date(value)) }
export function SessionList({ sessions }: { sessions: ClassSession[] }) {
  return sessions.length ? <div className="space-y-3">{sessions.map((session) => <article key={`${session.scheduleId}:${session.date}`} className={`${panelClass} flex items-start gap-4`}><CalendarDays className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" /><div className="min-w-0 space-y-1"><div className="flex flex-wrap gap-2"><Link className="font-semibold hover:text-primary" to={`/classes/${session.courseId}?tab=schedule`}>{session.courseTitle}</Link><Badge tone={session.status === 'cancelled' ? 'danger' : session.status === 'changed' ? 'warning' : 'neutral'}>{session.status}</Badge></div><p className={`text-sm ${session.status === 'cancelled' ? 'line-through text-muted-foreground' : ''}`}>{session.date} · {time(session.startsAt, session.timezone)} – {time(session.endsAt, session.timezone)}</p><p className="text-sm text-muted-foreground">{session.location} · {session.timezone}</p>{session.note && <p className="text-sm">{session.note}</p>}</div></article>)}</div> : <EmptyCourse>No class sessions in this date range.</EmptyCourse>
}

export function CourseSchedule({ course, compact = false }: { course: Course; compact?: boolean }) {
  const [startDate, setStartDate] = useState('')
  const [editing, setEditing] = useState<Schedule | null | undefined>(undefined)
  const [override, setOverride] = useState<Schedule | null>(null); const [overrideStatus, setOverrideStatus] = useState('cancelled')
  const [removing, setRemoving] = useState<Schedule | null>(null)
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const root = `/courses/${course.id}/schedules`
  const writable = course.canManage && course.status === 'active' && !compact
  const rules = useCourseData<Schedule[]>(!compact ? root : null)
  const sessions = useCourseData<ClassSession[]>(courseUrl(`/courses/${course.id}/schedule`, { startDate: startDate || undefined, days: compact ? 7 : 14 }))
  async function run(action: () => Promise<unknown>) {
    setError(null); setBusy(true)
    try { await action(); setEditing(undefined); setOverride(null); setRemoving(null); rules.refresh(); sessions.refresh() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    const data = { dayOfWeek: Number(form.get('day')), startTime: form.get('startTime'), endTime: form.get('endTime'), location: form.get('location'), effectiveStartDate: form.get('startDate'), effectiveEndDate: form.get('endDate') }
    void run(() => editing ? courseApi.put(`${root}/${editing.id}`, data) : courseApi.post(root, data))
  }
  function saveOverride(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!override) return
    const form = new FormData(event.currentTarget)
    void run(() => courseApi.put(`${root}/${override.id}/override`, { date: form.get('date'), status: overrideStatus, note: form.get('note') || null, replacementStartTime: form.get('startTime') || null, replacementEndTime: form.get('endTime') || null, replacementLocation: form.get('location') || null }))
  }
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-semibold">{compact ? 'Next classes' : 'Class schedule'}</h3>{writable && <Button onClick={() => setEditing(null)}>Add weekly session</Button>}</div><ErrorNotice error={error || rules.error || sessions.error} />
    {!compact && <Field label="Show 14 days starting"><input type="date" className={`${fieldClass} max-w-xs`} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></Field>}
    {sessions.loading && <LoadingCourse />}{sessions.data && <SessionList sessions={compact ? sessions.data.slice(0, 3) : sessions.data} />}
    {!compact && rules.data && <div className={`${panelClass} space-y-4`}><h4 className="font-semibold">Weekly timetable</h4>{rules.data.length === 0 && <p className="text-sm text-muted-foreground">No recurring sessions configured.</p>}{rules.data.map((rule) => <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3"><div><p className="font-medium">{days[rule.dayOfWeek]} · {rule.startTime.slice(0, 5)} – {rule.endTime.slice(0, 5)} · {rule.location}</p><p className="text-sm text-muted-foreground">{rule.effectiveStartDate} – {rule.effectiveEndDate}</p></div>{writable && <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setEditing(rule)}>Edit session</Button><Button variant="secondary" onClick={() => { setOverride(rule); setOverrideStatus('cancelled') }}>One-off change</Button><Button variant="outline" onClick={() => setRemoving(rule)}>Remove session</Button></div>}</div>)}</div>}
    <ModalDialog open={editing !== undefined} title="Weekly session" onClose={() => setEditing(undefined)} footer={<Button variant="secondary" onClick={() => setEditing(undefined)}>Cancel</Button>} panelClassName="max-h-[90vh] overflow-y-auto">{editing !== undefined && <form onSubmit={save} key={editing?.id || 'new'} className="space-y-4"><ErrorNotice error={error} /><Field label="Day of week"><select name="day" defaultValue={editing?.dayOfWeek || 0} className={fieldClass}>{days.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></Field><div className="grid grid-cols-2 gap-3"><Field label="Start time"><input name="startTime" type="time" required className={fieldClass} defaultValue={editing?.startTime} /></Field><Field label="End time"><input name="endTime" type="time" required className={fieldClass} defaultValue={editing?.endTime} /></Field><Field label="Effective start"><input name="startDate" type="date" required min={course.term.startDate} max={course.term.endDate} className={fieldClass} defaultValue={editing?.effectiveStartDate || course.term.startDate} /></Field><Field label="Effective end"><input name="endDate" type="date" required min={course.term.startDate} max={course.term.endDate} className={fieldClass} defaultValue={editing?.effectiveEndDate || course.term.endDate} /></Field></div><Field label="Location"><input name="location" required maxLength={180} className={fieldClass} defaultValue={editing?.location} /></Field><p className="text-sm text-muted-foreground">Times use the institutional timezone shown on upcoming sessions, not your device timezone.</p><Button type="submit" disabled={busy}>Save session</Button></form>}</ModalDialog>
    <ModalDialog open={Boolean(override)} title="One-off schedule change" onClose={() => setOverride(null)} footer={<Button variant="secondary" onClick={() => setOverride(null)}>Cancel</Button>} panelClassName="max-h-[90vh] overflow-y-auto">{override && <form onSubmit={saveOverride} className="space-y-4"><ErrorNotice error={error} /><Field label="Session date"><input name="date" type="date" required min={override.effectiveStartDate} max={override.effectiveEndDate} className={fieldClass} /></Field><Field label="Change type"><select value={overrideStatus} onChange={(event) => setOverrideStatus(event.target.value)} className={fieldClass}><option value="cancelled">Cancel session</option><option value="changed">Change time or room</option></select></Field>{overrideStatus === 'changed' && <><div className="grid grid-cols-2 gap-3"><Field label="Replacement start"><input name="startTime" type="time" className={fieldClass} /></Field><Field label="Replacement end"><input name="endTime" type="time" className={fieldClass} /></Field></div><Field label="Replacement location"><input name="location" maxLength={180} className={fieldClass} /></Field><p className="text-sm text-muted-foreground">Provide both times, a room, or both. Saving again replaces the change for that date.</p></>}<Field label="Note"><textarea name="note" maxLength={500} className={fieldClass} /></Field><Button type="submit" disabled={busy}>Save change</Button></form>}</ModalDialog>
    <ModalDialog open={Boolean(removing)} title="Remove weekly session?" description="This disables the recurring session and preserves its stored overrides." onClose={() => setRemoving(null)} footer={<><Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button><Button disabled={busy} onClick={() => removing && run(() => courseApi.delete(`${root}/${removing.id}`))}>Confirm removal</Button></>}><ErrorNotice error={error} /></ModalDialog>
  </section>
}
