import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useCourseData } from '@/hooks/use-course-data'
import { courseUrl } from '@/services/courses'
import type { Course, CourseMetrics, CourseResourceEngagement, Page, StudentEngagement } from '@/types/course'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from './course-ui'

export function NamedEngagement({ course, resource }: { course: Course; resource: CourseResourceEngagement }) {
  const [status, setStatus] = useState(''); const [search, setSearch] = useState(''); const [page, setPage] = useState(1)
  const list = useCourseData<Page<StudentEngagement>>(course.canManage ? courseUrl(`/courses/${course.id}/resources/${resource.resourceId}/engagement`, { status, search, page }) : null)
  if (!course.canManage) return null
  return <section className={`${panelClass} space-y-4`}><h3 className="text-lg font-semibold">Student engagement · {resource.title}</h3><p className="text-sm text-muted-foreground">Private to this class’s instructors and administrators. Current active student enrollments only.</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Engagement status"><select className={fieldClass} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All active students</option><option value="viewed">Seen</option><option value="not_viewed">Not seen</option><option value="downloaded">Downloaded</option><option value="not_downloaded">Not downloaded</option></select></Field><Field label="Search student engagement"><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} maxLength={200} className={fieldClass} /></Field></div><ErrorNotice error={list.error} />{list.loading && <LoadingCourse />}{list.data && <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border"><th className="py-3 pr-4">Student</th><th className="p-3">Views</th><th className="p-3">Downloads</th><th className="p-3">Last activity</th></tr></thead><tbody>{list.data.items.map((student) => <tr key={student.userId} className="border-b border-border"><td className="py-3 pr-4"><p className="font-medium">{student.fullName}</p><p className="text-muted-foreground">{student.email}</p></td><td className="p-3">{student.viewCount}</td><td className="p-3">{student.downloadCount}</td><td className="p-3 text-muted-foreground">{[student.lastViewedAt, student.lastDownloadedAt].filter(Boolean).sort().at(-1)?.replace('T', ' ').slice(0, 16) || 'No recorded activity'}</td></tr>)}</tbody></table></div>{!list.data.total && <EmptyCourse>No students match this engagement filter.</EmptyCourse>}<Pagination data={list.data} onPage={setPage} /></>}</section>
}

export function CourseAnalytics({ course }: { course: Course }) {
  const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [selected, setSelected] = useState<CourseResourceEngagement | null>(null)
  const metrics = useCourseData<CourseMetrics>(course.canManage ? `/courses/${course.id}/analytics` : null)
  const resources = useCourseData<Page<CourseResourceEngagement>>(course.canManage ? courseUrl(`/courses/${course.id}/analytics/resources`, { page, search }) : null)
  if (!course.canManage) return <EmptyCourse>Class analytics are available only to instructors and administrators.</EmptyCourse>
  return <div className="space-y-5"><ErrorNotice error={metrics.error || resources.error} />{metrics.loading && <LoadingCourse />}{metrics.data && <><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Active students', metrics.data.activeStudents], ['Total views', metrics.data.totalViews], ['Unique student viewers', metrics.data.uniqueStudentViewers], ['Total downloads', metrics.data.totalDownloads], ['Unique student downloaders', metrics.data.uniqueStudentDownloaders], ['Views this month', metrics.data.viewsThisMonth], ['Downloads this month', metrics.data.downloadsThisMonth], ['Unresolved questions', metrics.data.unresolvedQuestionCount]].map(([label, value]) => <div key={label} className={panelClass}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></div>)}</div><p className="text-sm leading-6 text-muted-foreground">{metrics.data.denominator}. {metrics.data.activityScope}. A shared resource may contribute to each eligible class. Counts change with enrollment and current approval; repeated events do not increase unique-student counts.</p></>}
    <Field label="Search resource engagement"><input className={fieldClass} value={search} maxLength={200} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></Field>{resources.loading && <LoadingCourse />}{resources.data && <><div className="space-y-3">{resources.data.items.map((resource) => <article key={resource.resourceId} className={`${panelClass} space-y-3`}><h3 className="font-semibold">{resource.title}</h3><div className="grid gap-2 text-sm sm:grid-cols-2"><p>Seen: <strong>{resource.uniqueStudentViewers} / {resource.activeStudents}</strong> · Not seen: {resource.notViewed}</p><p>Downloaded: <strong>{resource.uniqueStudentDownloaders} / {resource.activeStudents}</strong> · Not downloaded: {resource.notDownloaded}</p><p>Total views: {resource.totalViews}</p><p>Total downloads: {resource.totalDownloads}</p></div><Button variant="secondary" onClick={() => setSelected(resource)}>View student engagement</Button></article>)}</div>{!resources.data.total && <EmptyCourse>No approved class resources to measure yet.</EmptyCourse>}<Pagination data={resources.data} onPage={setPage} /></>}{selected && <NamedEngagement key={selected.resourceId} course={course} resource={selected} />}
    {metrics.data && <section className={panelClass} aria-label="Video engagement">
      <h3 className="font-semibold">Video engagement</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2"><p>Started: <strong>{metrics.data.videoStartedStudents ?? 0} / {metrics.data.activeStudents}</strong> students</p><p>Completed: <strong>{metrics.data.videoCompletedStudents ?? 0} / {metrics.data.activeStudents}</strong> students</p></div>
      <p className="mt-3 text-xs leading-6 text-muted-foreground">Unique current active students across approved class videos. Completion means reaching 95% of at least one video; seeking can count. This is separate from views and explicit downloads, and is not attendance or proof of learning.</p>
    </section>}
    {metrics.data && <div className="grid gap-5 lg:grid-cols-2">
      <RankedResources title="Most viewed resources" rows={metrics.data.topViews} courseId={course.id} />
      <RankedResources title="Most downloaded resources" rows={metrics.data.topDownloads} courseId={course.id} />
    </div>}
  </div>
}

function RankedResources({ title, rows, courseId }: { title: string; rows: CourseMetrics['topViews']; courseId: number }) {
  return <section className={`${panelClass} space-y-3`}>
    <h3 className="font-semibold">{title}</h3>
    <p className="text-sm text-muted-foreground">Top five by total events from the current active student cohort.</p>
    {rows.length ? <ol className="space-y-3">{rows.map((row) => <li key={row.resourceId} className="flex items-start justify-between gap-4 text-sm">
      <Link className="font-medium text-primary hover:underline" to={`/resources/${row.resourceId}?courseId=${courseId}`}>{row.title}</Link>
      <span className="shrink-0 tabular-nums text-muted-foreground">{row.count} events</span>
    </li>)}</ol> : <p className="text-sm text-muted-foreground">No recorded activity yet.</p>}
  </section>
}
