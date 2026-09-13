import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CourseAnnouncements } from '@/components/courses/course-announcements'
import { CourseSchedule } from '@/components/courses/course-schedule'
import { CourseResources } from '@/components/courses/course-resources'
import { CourseQuestions } from '@/components/courses/course-questions'
import { CourseRoster } from '@/components/courses/course-roster'
import { CourseSettings } from '@/components/courses/course-settings'
import { CourseAnalytics } from '@/components/courses/course-analytics'
import { ErrorNotice, LoadingCourse, panelClass } from '@/components/courses/course-ui'
import { useCourseData } from '@/hooks/use-course-data'
import type { Course } from '@/types/course'

export function CourseDetailPage() {
  const { courseId } = useParams(); const [params, setParams] = useSearchParams()
  const id = Number(courseId); const valid = Number.isInteger(id) && id > 0
  const result = useCourseData<Course>(valid ? `/courses/${id}` : null)
  if (result.loading) return <LoadingCourse />
  if (!result.data) return <section className={`${panelClass} space-y-4`}><h2 className="text-xl font-bold">Class not available</h2><p className="text-sm text-muted-foreground">This class may not exist, your request may still be pending, or your access may have ended.</p><ErrorNotice error={result.error} /><Button asChild variant="secondary"><Link to="/classes">Return to My Classes</Link></Button></section>
  const course = result.data
  const tabs = ['overview', 'resources', 'schedule', 'announcements', 'questions', ...(course.canManage ? ['students', 'analytics', 'settings'] : [])]
  const requested = params.get('tab') || 'overview'; const tab = tabs.includes(requested) ? requested : 'overview'
  return <div className="space-y-6"><Button asChild variant="ghost"><Link to="/classes">Back to classes</Link></Button><header className={panelClass}><div className="flex flex-wrap items-center gap-2"><Badge tone="primary">{course.code} · {course.section}</Badge><Badge>{course.status}</Badge></div><h2 className="mt-3 text-2xl font-bold tracking-tight">{course.title}</h2><p className="mt-2 text-sm text-muted-foreground">{course.subject.name} · {course.term.name} · {course.term.startDate} – {course.term.endDate}</p><p className="mt-2 text-sm">{course.instructors.map((person) => person.fullName).join(', ') || 'Instructor assignment pending'}</p>{course.description && <p className="mt-4 whitespace-pre-wrap text-base leading-7 text-muted-foreground">{course.description}</p>}{course.status === 'archived' && <p role="status" className="mt-4 rounded-lg bg-warning-soft p-3 text-sm text-warning">Archived class · teaching operations are read-only. Approved materials remain available to existing members.</p>}</header>
    <nav aria-label="Class sections" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5">{tabs.map((item) => <button key={item} className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold capitalize ${tab === item ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`} aria-current={tab === item ? 'page' : undefined} onClick={() => setParams({ tab: item })}>{item}{item === 'students' && course.pendingEnrollmentCount > 0 ? ` (${course.pendingEnrollmentCount})` : item === 'questions' && course.canManage ? ` (${course.unresolvedQuestionCount})` : ''}</button>)}</nav>
    <div key={`${course.id}:${tab}`}>
      <Button asChild variant="secondary" className="mb-4"><Link to={`/assistant?courseId=${course.id}`}>Ask about this class</Link></Button>
      {tab === 'overview' && <div className="space-y-6"><div className="grid gap-6 xl:grid-cols-2"><CourseSchedule course={course} compact /><CourseAnnouncements course={course} compact /></div><CourseResources course={course} compact /></div>}
      {tab === 'resources' && <CourseResources course={course} />}{tab === 'schedule' && <CourseSchedule course={course} />}{tab === 'announcements' && <CourseAnnouncements course={course} />}{tab === 'questions' && <CourseQuestions courseId={course.id} readOnly={course.status === 'archived'} />}
      {tab === 'students' && course.canManage && <CourseRoster course={course} onChanged={result.refresh} />}{tab === 'analytics' && course.canManage && <CourseAnalytics course={course} />}{tab === 'settings' && course.canManage && <CourseSettings course={course} onChanged={result.refresh} />}
    </div></div>
}
