import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ResourceCard } from '@/components/resource-card'
import { Button } from '@/components/ui/button'
import { useCourseData } from '@/hooks/use-course-data'
import { courseUrl } from '@/services/courses'
import type { Course, Page } from '@/types/course'
import type { LearningResource } from '@/types/resource'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination } from './course-ui'

export function CourseResources({ course, compact = false }: { course: Course; compact?: boolean }) {
  const [page, setPage] = useState(1); const [search, setSearch] = useState('')
  const list = useCourseData<Page<LearningResource>>(courseUrl('/resources', { courseId: course.id, page, search, size: compact ? 3 : 9 }))
  return <section className="space-y-4"><div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-semibold">{compact ? 'Recently approved materials' : 'Class resources'}</h3>{course.canManage && course.status === 'active' && <Button asChild variant="secondary"><Link to={`/resources/new?courseId=${course.id}`}>Create class resource</Link></Button>}</div>{!compact && <Field label="Search class resources"><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} maxLength={200} className={fieldClass} /></Field>}<ErrorNotice error={list.error} />{list.loading && <LoadingCourse />}{list.data && <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.data.items.map((resource) => <ResourceCard key={resource.id} resource={resource} courseId={course.id} />)}</div>{!list.data.total && <EmptyCourse>No approved materials in this class yet.</EmptyCourse>}{!compact && <Pagination data={list.data} onPage={setPage} />}</>}</section>
}
