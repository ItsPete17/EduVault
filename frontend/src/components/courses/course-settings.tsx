import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { useAuth } from '@/features/auth/auth-context'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Course, EnrollmentMode, Page } from '@/types/course'
import { EnrollmentModeField } from './course-form'
import { ErrorNotice, Field, fieldClass, panelClass } from './course-ui'

export function CourseSettings({ course, onChanged }: { course: Course; onChanged: () => void }) {
  const { user } = useAuth(); const admin = user?.role === 'admin'
  const [mode, setMode] = useState<EnrollmentMode>(course.enrollmentMode)
  const [search, setSearch] = useState(''); const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState<{ label: string; action: () => Promise<unknown> } | null>(null)
  const choices = useCourseData<Page<{ id: number; fullName: string; email: string }>>(admin ? courseUrl('/admin/users', { role: 'lecturer', isActive: true, search, size: 30 }) : null)
  const root = `/courses/${course.id}`; const active = course.status === 'active'
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await action(); setConfirmation(null); onChanged() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    void run(() => courseApi.patch(root, { description: form.get('description') || null, enrollmentMode: mode, ...(admin ? { title: form.get('title'), code: form.get('code'), section: form.get('section') } : {}) }))
  }
  return <div className="space-y-5"><ErrorNotice error={error || choices.error} /><form onSubmit={save} className={`${panelClass} space-y-4`}><h3 className="text-lg font-semibold">Class settings</h3>
    {admin && <div className="grid gap-4 sm:grid-cols-3"><Field label="Title"><input name="title" defaultValue={course.title} className={fieldClass} minLength={3} maxLength={180} required disabled={!active} /></Field><Field label="Code"><input name="code" defaultValue={course.code} className={fieldClass} minLength={2} maxLength={30} pattern="[A-Za-z0-9_-]+" required disabled={!active} /></Field><Field label="Section"><input name="section" defaultValue={course.section} className={fieldClass} maxLength={60} pattern="[A-Za-z0-9_-]+" required disabled={!active} /></Field></div>}
    <Field label="Description"><textarea name="description" defaultValue={course.description || ''} className={fieldClass} rows={4} maxLength={5000} disabled={!active} /></Field><fieldset disabled={!active}><EnrollmentModeField value={mode} onChange={setMode} /></fieldset><Button type="submit" disabled={busy || !active}>Save settings</Button>
    <div className="border-t border-border pt-4"><p className="text-sm font-semibold">Join code · share with intended students only</p><p className="my-3 break-all font-mono text-xl tracking-widest">{course.joinCode}</p><Button variant="secondary" disabled={busy || !active} onClick={() => setConfirmation({ label: 'Rotate join code? The previous code will stop working.', action: () => courseApi.post(`${root}/join-code`) })}>Regenerate code</Button></div></form>
    {admin && <section className={`${panelClass} space-y-4`}><h3 className="text-lg font-semibold">Instructors</h3><p className="text-sm text-muted-foreground">Only administrators assign or remove lecturers. No global role is changed here.</p>{course.instructors.map((person) => <div key={person.id} className="flex items-center justify-between gap-3"><span>{person.fullName}{person.isActive === false && <span className="ml-2 text-xs text-muted-foreground">Inactive account</span>}</span><Button variant="outline" disabled={busy || !active} onClick={() => setConfirmation({ label: `Remove ${person.fullName} as an instructor?`, action: () => courseApi.delete(`${root}/instructors/${person.id}`) })}>Remove instructor</Button></div>)}<Field label="Find lecturer"><input className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} maxLength={200} disabled={!active} /></Field><Field label="Assign instructor"><select className={fieldClass} value={selected} onChange={(event) => setSelected(event.target.value)} disabled={!active}><option value="">Select active lecturer</option>{choices.data?.items.filter((person) => !course.instructors.some((instructor) => instructor.id === person.id)).map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>)}</select></Field><Button disabled={busy || !selected || !active} onClick={() => run(() => courseApi.post(`${root}/instructors`, { userId: Number(selected) }))}>Assign lecturer</Button></section>}
    {admin && <section className={`${panelClass} space-y-3`}><h3 className="font-semibold">Historical lifecycle</h3><p className="text-sm text-muted-foreground">Archiving makes teaching operations read-only. Existing authorized members keep access to approved class materials.</p><Button variant="outline" disabled={busy} onClick={() => setConfirmation({ label: active ? 'Archive this class?' : 'Reactivate this class?', action: () => courseApi.patch(root, { status: active ? 'archived' : 'active' }) })}>{active ? 'Archive class' : 'Reactivate class'}</Button></section>}
    <ModalDialog open={Boolean(confirmation)} title="Confirm class change" description={confirmation?.label} onClose={() => setConfirmation(null)} footer={<><Button variant="secondary" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</Button><Button disabled={busy} onClick={() => confirmation && run(confirmation.action)}>Confirm</Button></>}><ErrorNotice error={error} /></ModalDialog>
  </div>
}
