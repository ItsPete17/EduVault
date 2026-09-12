import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Course, Enrollment, Page } from '@/types/course'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from './course-ui'

export function CourseRoster({ course, onChanged }: { course: Course; onChanged: () => void }) {
  const [search, setSearch] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1)
  const [email, setEmail] = useState(''); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Enrollment | null>(null)
  const root = `/courses/${course.id}/students`
  const list = useCourseData<Page<Enrollment>>(course.canManage ? courseUrl(root, { search, status, page }) : null)
  if (!course.canManage) return <EmptyCourse>Student rosters are available only to class instructors and administrators.</EmptyCourse>
  async function change(operation: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await operation(); setRemoving(null); setEmail(''); list.refresh(); onChanged() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  function add(event: FormEvent) { event.preventDefault(); void change(() => courseApi.post(root, { email })) }
  return <div className="space-y-5"><ErrorNotice error={error || list.error} />
    {course.status === 'active' && <form onSubmit={add} className={`${panelClass} flex flex-col items-end gap-3 sm:flex-row`}><div className="w-full flex-1"><Field label="Add student by email"><input type="email" required className={fieldClass} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="student@university.edu" /></Field></div><Button type="submit" disabled={busy}>Add student</Button></form>}
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Search roster"><input className={fieldClass} value={search} maxLength={200} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></Field><Field label="Enrollment status"><select className={fieldClass} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All enrollments</option><option value="pending">Pending</option><option value="active">Active</option><option value="removed">Removed</option></select></Field></div>
    {list.loading && <LoadingCourse />}{list.data && <><div className="space-y-3">{list.data.items.map((student) => <article key={student.id} className={`${panelClass} flex flex-wrap items-center justify-between gap-3`}><div><h3 className="font-semibold">{student.fullName}</h3><p className="break-all text-sm text-muted-foreground">{student.email}</p><p className="mt-1 text-sm text-muted-foreground">Joined {new Date(student.createdAt).toLocaleDateString()}</p></div><Badge tone={student.status === 'pending' ? 'warning' : 'neutral'}>{student.status}</Badge>{course.status === 'active' && <div className="flex flex-wrap gap-2">{student.status !== 'active' && <Button variant="secondary" disabled={busy} onClick={() => change(() => courseApi.patch(`${root}/${student.userId}`, { status: 'active' }))}>{student.status === 'pending' ? 'Approve' : 'Re-enroll'}</Button>}{student.status !== 'removed' && <Button variant="outline" disabled={busy} onClick={() => setRemoving(student)}>{student.status === 'pending' ? 'Reject' : 'Remove'}</Button>}</div>}</article>)}</div>{!list.data.total && <EmptyCourse>No enrollments match these filters.</EmptyCourse>}<Pagination data={list.data} onPage={setPage} /></>}
    <ModalDialog open={Boolean(removing)} title="Remove class access?" description="Current access will end. Saved relationships, authored posts, and historical activity are retained." onClose={() => setRemoving(null)} footer={<><Button variant="secondary" disabled={busy} onClick={() => setRemoving(null)}>Cancel</Button><Button disabled={busy} onClick={() => removing && change(() => courseApi.patch(`${root}/${removing.userId}`, { status: 'removed' }))}>Confirm removal</Button></>}><p>{removing?.fullName}</p><ErrorNotice error={error} /></ModalDialog>
  </div>
}
