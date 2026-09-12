import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BookOpen, Plus, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { CourseForm } from '@/components/courses/course-form'
import { CourseOperationalSummary } from '@/components/courses/course-operational-summary'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from '@/components/courses/course-ui'
import { useAuth } from '@/features/auth/auth-context'
import { useCourseData } from '@/hooks/use-course-data'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { courseUrl } from '@/services/courses'
import type { ClassSession, Course, Page, Term } from '@/types/course'
import type { Subject } from '@/types/resource'

export function ClassesPage() {
  const { user } = useAuth(); const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') || '')
  const debounced = useDebouncedValue(search)
  const [creating, setCreating] = useState(false)
  const page = Math.max(1, Number(params.get('page')) || 1)
  const admin = user?.role === 'admin'
  const upcoming = useCourseData<ClassSession[]>('/courses/upcoming?days=7&limit=100')
  const list = useCourseData<Page<Course>>(courseUrl('/courses', { search: debounced, page, size: 12, status: params.get('status') || undefined, academicTermId: params.get('term') || undefined, subjectId: params.get('subject') || undefined, instructorId: params.get('instructor') || undefined }))
  const terms = useCourseData<Page<Term>>('/academic-terms?size=100')
  const subjects = useCourseData<Subject[]>(admin ? '/subjects' : null)
  const instructors = useCourseData<Page<{ id: number; fullName: string }>>(admin ? '/admin/users?role=lecturer&size=100' : null)
  function filter(key: string, value: string) { setParams((current) => { const next = new URLSearchParams(current); if (value) next.set(key, value); else next.delete(key); if (key !== 'page') next.delete('page'); return next }) }
  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-2xl font-bold tracking-tight">{admin ? 'Class management' : 'My Classes'}</h2><p className="mt-1 text-sm text-muted-foreground">{user?.role === 'student' ? 'Your enrolled classes and pending requests.' : 'Your teaching workspace, one class at a time.'}</p></div>
    {user?.role === 'student' ? <Button asChild><Link to="/classes/join"><Plus aria-hidden="true" />Join class</Link></Button> : <Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />Create class</Button>}</div>
    <section className={`${panelClass} grid gap-4 sm:grid-cols-3`} aria-label="Class filters"><Field label="Search classes"><input className={fieldClass} value={search} maxLength={200} onChange={(event) => { setSearch(event.target.value); filter('search', event.target.value) }} placeholder="Title, code or section" /></Field>
      <Field label="Term"><select className={fieldClass} value={params.get('term') || ''} onChange={(event) => filter('term', event.target.value)}><option value="">All terms</option>{terms.data?.items.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></Field>
      <Field label="Class status"><select className={fieldClass} value={params.get('status') || ''} onChange={(event) => filter('status', event.target.value)}><option value="">Active and archived</option><option value="active">Active</option><option value="archived">Archived</option></select></Field>
      {admin && <><Field label="Subject"><select className={fieldClass} value={params.get('subject') || ''} onChange={(event) => filter('subject', event.target.value)}><option value="">All subjects</option>{subjects.data?.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></Field><Field label="Instructor"><select className={fieldClass} value={params.get('instructor') || ''} onChange={(event) => filter('instructor', event.target.value)}><option value="">All instructors</option>{instructors.data?.items.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.fullName}</option>)}</select></Field></>}
    </section><ErrorNotice error={list.error || terms.error || subjects.error || instructors.error} />{list.error && <Button variant="secondary" onClick={list.refresh}>Try again</Button>}
    {list.loading && <LoadingCourse />}{list.data && <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.data.items.map((course) => <article key={course.id} className={`${panelClass} flex flex-col gap-4`}><div className="flex items-start justify-between gap-2"><BookOpen className="size-6 text-primary" aria-hidden="true" /><Badge tone={course.status === 'active' ? 'primary' : 'neutral'}>{course.status}</Badge></div><div><p className="text-sm font-semibold text-primary">{course.code} · {course.section}</p><h3 className="mt-1 text-lg font-bold">{course.title}</h3><p className="mt-1 text-sm text-muted-foreground">{course.term.name} · {course.subject.name}</p><p className="mt-2 text-sm text-muted-foreground">{course.instructors.map((person) => person.fullName).join(', ') || 'Instructor assignment pending'}</p></div>
      {course.enrollmentStatus === 'pending' ? <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">Awaiting instructor approval. Class content will become available after approval.</p> : <><div className="flex flex-wrap gap-3 text-sm"><span>{course.resourceCount} resources</span>{course.canManage && <><span className="flex gap-1"><UsersRound className="size-4" aria-hidden="true" />{course.activeStudentCount} students</span><span>{course.pendingEnrollmentCount} pending</span><span>{course.unresolvedQuestionCount} unresolved</span></>}</div><CourseOperationalSummary course={course} sessions={upcoming.data} /><Button asChild variant="secondary" className="mt-auto"><Link to={`/classes/${course.id}`}>Open class</Link></Button></>}
    </article>)}</div>{!list.data.total && <EmptyCourse>{user?.role === 'student' ? 'No classes yet. Join with a code from your instructor.' : 'No classes match these filters.'}</EmptyCourse>}<Pagination data={list.data} onPage={(value) => filter('page', String(value))} /></>}
    <ModalDialog open={creating} title="Create class" onClose={() => setCreating(false)} footer={<Button variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>} panelClassName="max-h-[90vh] overflow-y-auto"><CourseForm onSaved={(course) => navigate(`/classes/${course.id}`)} /></ModalDialog>
  </div>
}
