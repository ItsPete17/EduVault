import {
  AlertCircle,
  ArrowRight,
  ClipboardCheck,
  Filter,
  Paperclip,
  Search,
  UserRound,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { getCategories, getSubjects } from '@/services/catalog'
import { getReviewQueue } from '@/services/reviews'
import type { Category, ResourceSort, ReviewQueuePage, Subject } from '@/types/resource'

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
}).format(new Date(value))

const selectClassName = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-card-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

export function AdminReviewQueuePage() {
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [sort, setSort] = useState<ResourceSort>('newest')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ReviewQueuePage | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>((location.state as { message?: string } | null)?.message ?? null)
  const debouncedQuery = useDebouncedValue(query)

  useEffect(() => {
    let active = true
    Promise.all([getCategories(), getSubjects()])
      .then(([categoryItems, subjectItems]) => {
        if (!active) return
        setCategories(categoryItems)
        setSubjects(subjectItems)
      })
      .catch(() => {
        if (active) setError('Some review filters could not be loaded.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getReviewQueue({
      search: debouncedQuery.trim() || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      subjectId: subjectId ? Number(subjectId) : undefined,
      sort,
      page,
      size: 10,
    })
      .then((result) => {
        if (active) setData(result)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [categoryId, debouncedQuery, page, sort, subjectId])

  const clearFilters = () => {
    setQuery('')
    setCategoryId('')
    setSubjectId('')
    setSort('newest')
    setPage(1)
  }

  const hasFilters = Boolean(query || categoryId || subjectId || sort !== 'newest')

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Administration</p>
          <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Pending review</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Evaluate pending learning resources and their private attachments before publication.</p>
        </div>
        <div className="rounded-xl border border-warning/20 bg-warning-soft px-4 py-3 text-sm text-warning">
          <span className="font-bold">{data?.total ?? '—'}</span> pending {data?.total === 1 ? 'submission' : 'submissions'}
        </div>
      </section>

      {notice && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success" role="status">
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">Dismiss</button>
        </div>
      )}

      <section className="rounded-xl border border-border bg-card p-4 shadow-soft" aria-label="Review queue filters">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"><Filter className="size-3.5" aria-hidden="true" /> Queue filters</div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_200px_200px_160px_auto]">
          <div className="relative">
            <label htmlFor="review-search" className="sr-only">Search pending resources</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="review-search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search title or description…" className="pl-9" />
          </div>
          <label className="grid gap-1"><span className="sr-only">Category</span><select className={selectClassName} value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1) }}><option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="grid gap-1"><span className="sr-only">Subject</span><select className={selectClassName} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setPage(1) }}><option value="">All subjects</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <label className="grid gap-1"><span className="sr-only">Sort queue</span><select className={selectClassName} value={sort} onChange={(event) => { setSort(event.target.value as ResourceSort); setPage(1) }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title_asc">Title A–Z</option><option value="title_desc">Title Z–A</option></select></label>
          <Button type="button" variant="ghost" onClick={clearFilters} disabled={!hasFilters}>Clear</Button>
        </div>
      </section>

      {error && <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {error}</div>}

      {loading ? (
        <div className="space-y-3" aria-label="Loading review queue">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-40 rounded-xl" />)}</div>
      ) : data && data.items.length > 0 ? (
        <div className="space-y-3">
          {data.items.map((resource) => (
            <article key={resource.id} className="group rounded-xl border border-border bg-card p-5 shadow-soft transition hover:border-primary/30 hover:shadow-md">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><ClipboardCheck className="size-5" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Badge tone="warning">Pending review</Badge><Badge>{resource.subject.code}</Badge><span className="text-[11px] font-semibold text-muted-foreground">{resource.category.name}</span></div>
                  <Link to={`/admin/reviews/${resource.id}`} className="mt-2 block truncate text-base font-bold text-card-foreground transition group-hover:text-primary">{resource.title}</Link>
                  <p className="mt-1 line-clamp-1 text-xs leading-5 text-muted-foreground">{resource.description || 'No description provided.'}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><UserRound className="size-3.5" aria-hidden="true" /> {resource.uploader.fullName}</span>
                    <span className="inline-flex items-center gap-1.5"><Paperclip className="size-3.5" aria-hidden="true" /> {resource.attachmentCount} {resource.attachmentCount === 1 ? 'attachment' : 'attachments'}</span>
                    <span>Submitted {formatDate(resource.updatedAt)}</span>
                  </div>
                </div>
                <Button asChild variant="secondary" className="shrink-0"><Link to={`/admin/reviews/${resource.id}`}>Open review <ArrowRight aria-hidden="true" /></Link></Button>
              </div>
            </article>
          ))}
          {data.pages > 1 && (
            <nav className="flex items-center justify-between rounded-xl border border-border bg-card p-3" aria-label="Review queue pagination">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span className="text-xs text-muted-foreground">Page {data.page} of {data.pages} · {data.total} total</span>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </nav>
          )}
        </div>
      ) : (
        <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-success-soft text-success"><ClipboardCheck className="size-5" aria-hidden="true" /></span>
          <h3 className="mt-4 text-base font-semibold text-card-foreground">{hasFilters ? 'No pending resources match these filters' : 'The review queue is clear'}</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{hasFilters ? 'Clear a filter or broaden your search.' : 'New lecturer submissions will appear here automatically.'}</p>
          {hasFilters && <Button type="button" variant="secondary" className="mt-5" onClick={clearFilters}>Clear filters</Button>}
        </div>
      )}
    </div>
  )
}
