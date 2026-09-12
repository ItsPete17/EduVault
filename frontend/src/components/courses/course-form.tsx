import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Course, EnrollmentMode, Page, Term } from '@/types/course'
import type { Subject } from '@/types/resource'
import { ErrorNotice, Field, fieldClass } from './course-ui'

export function EnrollmentModeField({ value, onChange }: { value: EnrollmentMode; onChange: (value: EnrollmentMode) => void }) {
  return <Field label="Enrollment mode"><select className={fieldClass} value={value} onChange={(event) => onChange(event.target.value as EnrollmentMode)}><option value="closed">Closed · instructor adds students</option><option value="approval_required">Code + instructor approval</option><option value="open_with_code">Open with code</option></select></Field>
}

export function CourseForm({ onSaved }: { onSaved: (course: Course) => void }) {
  const [termSearch, setTermSearch] = useState('')
  const terms = useCourseData<Page<Term>>(courseUrl('/academic-terms', { search: termSearch, size: 100 }))
  const subjects = useCourseData<Subject[]>('/subjects')
  const [mode, setMode] = useState<EnrollmentMode>('closed')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      onSaved(await courseApi.post<Course>('/courses', { title: form.get('title'), code: form.get('code'), section: form.get('section'), description: form.get('description') || null, subjectId: Number(form.get('subject')), academicTermId: Number(form.get('term')), enrollmentMode: mode }))
    } catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="space-y-4"><ErrorNotice error={error || terms.error || subjects.error} />
    <Field label="Class title"><input name="title" required minLength={3} maxLength={180} className={fieldClass} /></Field>
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Course code"><input name="code" required minLength={2} maxLength={30} pattern="[A-Za-z0-9_-]+" className={fieldClass} placeholder="SWE401" /></Field><Field label="Section"><input name="section" required maxLength={60} pattern="[A-Za-z0-9_-]+" className={fieldClass} placeholder="22BITV01" /></Field></div>
    <Field label="Subject"><select name="subject" required className={fieldClass}><option value="">Select a subject</option>{subjects.data?.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}</select></Field>
    <Field label="Find term"><input value={termSearch} onChange={(event) => setTermSearch(event.target.value)} className={fieldClass} placeholder="Search academic terms" /></Field>
    <Field label="Academic term"><select name="term" required className={fieldClass}><option value="">Select a term</option>{terms.data?.items.map((term) => <option key={term.id} value={term.id}>{term.name}{!term.isActive && ' · inactive'}</option>)}</select></Field>
    <Field label="Description"><textarea name="description" rows={3} maxLength={5000} className={fieldClass} /></Field><EnrollmentModeField value={mode} onChange={setMode} />
    <p className="text-sm text-muted-foreground">Subject and term are fixed after creation to preserve teaching history. Lecturers creating a class become its instructor.</p>
    <Button type="submit" disabled={busy || terms.loading || subjects.loading}>{busy ? 'Creating…' : 'Create class'}</Button>
  </form>
}
