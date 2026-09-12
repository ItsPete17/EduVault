import { useState } from 'react'
import { useCourseData } from '@/hooks/use-course-data'
import { courseUrl } from '@/services/courses'
import type { Course, Page } from '@/types/course'
import { ErrorNotice, Field, fieldClass, Pagination } from './course-ui'

export function ResourceAudience({ visibility, courseIds, onChange }: { visibility: 'public' | 'course'; courseIds: number[]; onChange: (visibility: 'public' | 'course', ids: number[]) => void }) {
  const [search, setSearch] = useState(''); const [page, setPage] = useState(1)
  const courses = useCourseData<Page<Course>>(visibility === 'course' ? courseUrl('/courses', { manage: true, status: 'active', search, page, size: 10 }) : null)
  return <fieldset className="space-y-4 rounded-xl border border-border p-4"><legend className="px-2 text-sm font-semibold">Resource audience</legend><Field label="Visibility"><select value={visibility} onChange={(event) => onChange(event.target.value as 'public' | 'course', event.target.value === 'public' ? [] : courseIds)} className={fieldClass}><option value="public">Public · approved university library</option><option value="course">Course-only · enrolled classes</option></select></Field>
    <p className="text-sm leading-6 text-muted-foreground">Approval and audience are separate. Changing visibility or class assignments requires a new review. Course-only materials are never placed in the anonymous library.</p>
    {visibility === 'course' && <><Field label="Find classes to associate"><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} className={fieldClass} maxLength={200} /></Field><ErrorNotice error={courses.error} /><p className="text-sm font-medium">{courseIds.length} classes selected (maximum 50)</p><div className="space-y-3">{courses.data?.items.map((course) => <label key={course.id} className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={courseIds.includes(course.id)} disabled={!courseIds.includes(course.id) && courseIds.length >= 50} onChange={(event) => onChange(visibility, event.target.checked ? [...courseIds, course.id] : courseIds.filter((id) => id !== course.id))} /><span>{course.title} · {course.section}<span className="block text-muted-foreground">{course.term.name}</span></span></label>)}</div>{courses.data && <Pagination data={courses.data} onPage={setPage} />}{!courses.loading && courses.data?.total === 0 && <p className="text-sm text-muted-foreground">No active classes you can manage match this search.</p>}</>}
  </fieldset>
}
