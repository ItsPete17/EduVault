import { AlertCircle, FileClock, LoaderCircle } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ResourceAudience } from '@/components/courses/resource-audience'
import { courseApi } from '@/services/courses'
import type { Course, Page } from '@/types/course'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getCategories, getSubjects } from '@/services/catalog'
import type { Category, LearningResource, ResourceInput, Subject } from '@/types/resource'

const fieldClassName = 'mt-2 h-11 w-full rounded-lg border border-input bg-card px-3.5 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'

export function ResourceMetadataForm({
  resource,
  submitLabel,
  error,
  onSubmit,
}: {
  resource?: LearningResource
  submitLabel: string
  error: string | null
  onSubmit: (input: ResourceInput) => Promise<void>
}) {
  const [title, setTitle] = useState(resource?.title ?? '')
  const [description, setDescription] = useState(resource?.description ?? '')
  const [categoryId, setCategoryId] = useState(resource?.category.id ? String(resource.category.id) : '')
  const [subjectId, setSubjectId] = useState(resource?.subject.id ? String(resource.subject.id) : '')
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [params] = useSearchParams()
  const initialCourse = Number(params.get('courseId'))
  const [visibility, setVisibility] = useState<'public' | 'course'>(resource?.visibility || (initialCourse > 0 ? 'course' : 'public'))
  const [courseIds, setCourseIds] = useState<number[]>(initialCourse > 0 && !resource ? [initialCourse] : [])
  const [audienceLoading, setAudienceLoading] = useState(resource?.visibility === 'course')
  const [audienceError, setAudienceError] = useState<string | null>(null)
  useEffect(() => {
    if (resource?.visibility !== 'course') return
    let active = true
    courseApi.get<Page<Course>>(`/courses?resource_id=${resource.id}&manage=true&size=100`).then((result) => {
      if (active) setCourseIds(result.items.map((course) => course.id))
    }).catch((failure: Error) => { if (active) setAudienceError(failure.message) }).finally(() => { if (active) setAudienceLoading(false) })
    return () => { active = false }
  }, [resource?.id, resource?.visibility])

  useEffect(() => {
    let active = true
    Promise.all([getCategories(), getSubjects()])
      .then(([categoryItems, subjectItems]) => {
        if (!active) return
        setCategories(categoryItems)
        setSubjects(subjectItems)
      })
      .catch((requestError: Error) => {
        if (active) setCatalogError(requestError.message)
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })
    return () => { active = false }
  }, [])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!categoryId || !subjectId) return
    setSubmitting(true)
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        categoryId: Number(categoryId),
        subjectId: Number(subjectId),
        visibility,
        courseIds,
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (catalogLoading) {
    return <div className="grid gap-6 lg:grid-cols-[1fr_320px]"><Skeleton className="h-[480px] rounded-xl" /><Skeleton className="h-56 rounded-xl" /></div>
  }

  const catalogEmpty = categories.length === 0 || subjects.length === 0

  return (
    <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
        <div>
          <h3 className="text-base font-semibold text-card-foreground">Resource information</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Describe the learning material clearly so students can find it later.</p>
        </div>

        {(error || catalogError || audienceError) && (
          <div className="mt-5 flex items-start gap-3 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{error || catalogError || audienceError}</p>
          </div>
        )}

        {catalogEmpty && !catalogError && (
          <div className="mt-5 rounded-lg border border-warning/20 bg-warning-soft px-4 py-3 text-sm text-warning" role="alert">
            An administrator must create at least one category and subject before resources can be created.
          </div>
        )}

        <div className="mt-6 space-y-5">
          <div>
            <label htmlFor="resource-title" className="text-sm font-semibold text-foreground">Title</label>
            <Input id="resource-title" value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={220} required placeholder="e.g. Database Normalization Guide" className="mt-2" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">Use a specific, meaningful title between 3 and 220 characters.</p>
          </div>

          <div>
            <label htmlFor="resource-description" className="text-sm font-semibold text-foreground">Description</label>
            <textarea id="resource-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} rows={7} placeholder="Explain the topics, purpose, and intended audience..." className={`${fieldClassName} h-auto resize-y py-3 leading-6`} />
            <p className="mt-1.5 text-right text-[11px] text-muted-foreground">{description.length} / 5,000</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="resource-category" className="text-sm font-semibold text-foreground">Category</label>
              <select id="resource-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={fieldClassName} required>
                <option value="">Select a category</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="resource-subject" className="text-sm font-semibold text-foreground">Subject</label>
              <select id="resource-subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className={fieldClassName} required>
                <option value="">Select a subject</option>
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-6"><ResourceAudience visibility={visibility} courseIds={courseIds} onChange={(value, ids) => { setVisibility(value); setCourseIds(ids) }} /></div>
        <div className="mt-7 flex justify-end border-t border-border pt-5">
          <Button type="submit" disabled={submitting || catalogEmpty || Boolean(catalogError) || audienceLoading || Boolean(audienceError) || (visibility === 'course' && courseIds.length === 0)}>
            {submitting && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {submitting ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </section>

      <aside className="space-y-4">
        {resource && (
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Current status</p>
            <Badge className="mt-3 capitalize">{resource.status}</Badge>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Edits to approved or rejected resources return them to pending review. Previous review metadata is cleared.</p>
          </section>
        )}
        <section className="rounded-xl border border-primary/15 bg-primary-soft p-5 text-primary">
          <span className="grid size-10 place-items-center rounded-lg bg-card/70"><FileClock className="size-5" aria-hidden="true" /></span>
          <h3 className="mt-4 text-sm font-semibold">Review-ready workflow</h3>
          <p className="mt-2 text-xs leading-5 opacity-80">Save the resource metadata, then manage its private attachments from Resource Details before submitting it for approval.</p>
        </section>
      </aside>
    </form>
  )
}
