import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { useCourseData } from '@/hooks/use-course-data'
import type { Announcement, ClassSession, CourseSummary, Page, Question } from '@/types/course'
import { SessionList } from './course-schedule'
import { EmptyCourse, ErrorNotice, panelClass } from './course-ui'

export function CourseDashboard() {
  const { user } = useAuth(); const manager = user?.role !== 'student'
  const summary = useCourseData<CourseSummary>('/courses/summary')
  const sessions = useCourseData<ClassSession[]>(user?.role !== 'admin' ? '/courses/upcoming?days=7&limit=3' : null)
  const announcements = useCourseData<Page<Announcement>>(user?.role === 'student' ? '/courses/announcements?size=3' : null)
  const attention = useCourseData<Page<Question>>(manager ? '/courses/attention?status=open&unanswered=true&size=3' : null)
  return <section className="space-y-4" aria-label="Class workspace summary"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Your classes</h2><Button asChild variant="secondary"><Link to={user?.role === 'admin' ? '/admin/courses' : '/classes'}>Open class workspace</Link></Button></div><ErrorNotice error={summary.error || sessions.error || announcements.error || attention.error} />
    {summary.data && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Active classes', summary.data.activeCourses], ...(manager ? [['Active students across classes', summary.data.activeStudents], ['Pending enrollments', summary.data.pendingEnrollments], ['Unresolved questions', summary.data.unresolvedQuestions]] : []), ...(summary.data.activeTerms !== undefined ? [['Active terms', summary.data.activeTerms]] : [])].map(([label, value]) => <div key={label} className={panelClass}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></div>)}</div>}
    <div className="grid gap-5 xl:grid-cols-2">{sessions.data && <section className="space-y-3"><h3 className="font-semibold">Today & next classes</h3><SessionList sessions={sessions.data} /></section>}
    {announcements.data && <section className={`${panelClass} space-y-3`}><h3 className="font-semibold">Recent class announcements</h3>{announcements.data.items.map((item) => <Link key={item.id} className="block border-t border-border pt-3 text-sm hover:text-primary" to={`/classes/${item.courseId}?tab=announcements`}><p className="font-semibold">{item.title}</p><p className="mt-1 line-clamp-2 text-muted-foreground">{item.body}</p></Link>)}{!announcements.data.total && <EmptyCourse>No recent announcements.</EmptyCourse>}</section>}
    {attention.data && <section className={`${panelClass} space-y-3`}><h3 className="font-semibold">Newest unanswered questions</h3>{attention.data.items.map((item) => <Link key={item.id} className="block border-t border-border pt-3 text-sm hover:text-primary" to={`/resources/${item.resourceId}?courseId=${item.courseId}`}><p className="font-semibold">{item.title}</p><p className="mt-1 text-muted-foreground">{item.author.fullName} · {new Date(item.createdAt).toLocaleDateString()}</p></Link>)}{!attention.data.total && <EmptyCourse>No unanswered questions in your active classes.</EmptyCourse>}</section>}
    {summary.data?.coursesByTerm && <section className={`${panelClass} space-y-3`}><h3 className="font-semibold">Classes by term</h3>{summary.data.coursesByTerm.map((term) => <Link key={term.id} to={`/admin/courses?term=${term.id}`} className="flex justify-between gap-3 text-sm hover:text-primary"><span>{term.name}</span><strong>{term.count}</strong></Link>)}</section>}</div>
  </section>
}
