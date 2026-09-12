import { Link } from 'react-router-dom'
import type { ClassSession, Course } from '@/types/course'

export function CourseOperationalSummary({ course, sessions }: { course: Course; sessions: ClassSession[] | null }) {
  const next = sessions?.find((session) => session.courseId === course.id && session.status !== 'cancelled')
  return <div className="space-y-2 border-t border-border pt-3 text-sm text-muted-foreground">{course.canManage && course.recentViews !== undefined && <p>Past 7 days: <strong className="text-foreground">{course.recentViews}</strong> views · <strong className="text-foreground">{course.recentDownloads}</strong> downloads</p>}{next ? <p>Next: {next.date} · {new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: next.timezone }).format(new Date(next.startsAt))} · {next.location}<span className="block">{next.timezone}</span></p> : <Link className="text-primary hover:underline" to={`/classes/${course.id}?tab=schedule`}>View class timetable</Link>}</div>
}
