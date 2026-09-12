import {
  AlertCircle,
  Filter,
  Grid2X2,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ResourceCard } from '@/components/resource-card'
import { useAuth } from '@/features/auth/auth-context'
import { useCourseData } from '@/hooks/use-course-data'
import type { Course, Page } from '@/types/course'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { cn } from '@/lib/utils'
import { getCategories, getSubjects } from '@/services/catalog'
import { getResources } from '@/services/resources'
import type { Category, ResourcePage, ResourceSort, Subject } from '@/types/resource'

const selectClassName = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'

function positiveNumber(value: string | null, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function LibraryPage() {
  const { user } = useAuth()
  const courses = useCourseData<Page<Course>>(user ? '/courses?size=100' : null)
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('search') ?? '')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [data, setData] = useState<ResourcePage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const debouncedQuery = useDebouncedValue(query)
  const queryString = searchParams.toString()

  const categoryId = positiveNumber(searchParams.get('category'), 0)
  const courseId = positiveNumber(searchParams.get('course'), 0)
  const audience = searchParams.get('audience')
  const visibility = audience === 'public' || audience === 'course' ? audience : undefined
  const subjectId = positiveNumber(searchParams.get('subject'), 0)
  const page = positiveNumber(searchParams.get('page'), 1)
  const sort = (searchParams.get('sort') as ResourceSort | null) ?? 'newest'
  const searchTerm = searchParams.get('search') || undefined

  useEffect(() => {
    setSearchParams((current) => {
      if ((current.get('search') ?? '') === debouncedQuery.trim()) return current
      const next = new URLSearchParams(current)
      if (debouncedQuery.trim()) next.set('search', debouncedQuery.trim())
      else next.delete('search')
      next.delete('page')
      return next
    }, { replace: true })
  }, [debouncedQuery, setSearchParams])

  useEffect(() => {
    let active = true
    Promise.all([getCategories(), getSubjects()])
      .then(([categoryItems, subjectItems]) => {
        if (!active) return
        setCategories(categoryItems)
        setSubjects(subjectItems)
      })
      .catch(() => {
        if (active) setError('The resource catalog could not be loaded. Please try again.')
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getResources({
      search: searchTerm,
      categoryId: categoryId || undefined,
      visibility,
      courseId: courseId || undefined,
      subjectId: subjectId || undefined,
      page,
      size: 12,
      sort,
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
  }, [categoryId, courseId, visibility, page, queryString, retry, searchTerm, sort, subjectId, user?.id])

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setSearchParams(next)
  }

  const hasFilters = Boolean(query || categoryId || subjectId || courseId || visibility || sort !== 'newest')
  const clearFilters = () => {
    setQuery('')
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  const resultLabel = useMemo(() => {
    if (!data) return 'Resources'
    return `${data.total} ${data.total === 1 ? 'resource' : 'resources'}`
  }, [data])

  return (
    <div>
      <section className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Approved collection</p>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-card-foreground sm:text-3xl">Find the material you need.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Search approved learning-resource metadata published by your university lecturers.</p>
          </div>
          <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
            <span className="size-2 rounded-full bg-success" /> Live catalog data
          </div>
        </div>

        {user && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-sm font-medium">Audience<select className={selectClassName} value={visibility || ''} onChange={(event) => setParam('audience', event.target.value)}><option value="">All accessible resources</option><option value="public">Public library</option><option value="course">My course materials</option></select></label><label className="grid gap-2 text-sm font-medium">Class<select className={selectClassName} value={courseId || ''} onChange={(event) => setParam('course', event.target.value)}><option value="">All my classes</option>{courses.data?.items.filter((course) => course.canManage || course.enrollmentStatus === 'active').map((course) => <option key={course.id} value={course.id}>{course.title} · {course.section}</option>)}</select></label></div>}
        <div className="relative mt-6">
          <label htmlFor="library-search" className="sr-only">Search learning resources</label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="library-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search titles and descriptions..."
            className="h-13 rounded-xl pl-12 pr-10 text-[15px]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Clear search">
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_0.8fr_auto]">
          <label className="sr-only" htmlFor="category-filter">Filter by category</label>
          <select id="category-filter" className={selectClassName} value={categoryId || ''} disabled={catalogLoading} onChange={(event) => setParam('category', event.target.value)}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="subject-filter">Filter by subject</label>
          <select id="subject-filter" className={selectClassName} value={subjectId || ''} disabled={catalogLoading} onChange={(event) => setParam('subject', event.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="sort-resources">Sort resources</label>
          <select id="sort-resources" className={selectClassName} value={sort} onChange={(event) => setParam('sort', event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title_asc">Title A–Z</option>
            <option value="title_desc">Title Z–A</option>
          </select>
          <Button variant="secondary" onClick={clearFilters} disabled={!hasFilters} className="justify-center xl:px-3" title="Clear all filters">
            <SlidersHorizontal aria-hidden="true" /><span>Reset</span>
          </Button>
        </div>
      </section>

      <div className="mt-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-foreground">{loading ? 'Loading resources…' : resultLabel}</p>
          <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">Only approved records are returned by the public API.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><Filter className="size-3.5" aria-hidden="true" /> View</span>
          <div className="flex rounded-lg border border-border bg-card p-1 shadow-sm">
            <button type="button" onClick={() => setView('grid')} className={cn('grid size-8 place-items-center rounded-md transition', view === 'grid' ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground')} aria-label="Grid view" aria-pressed={view === 'grid'}><Grid2X2 className="size-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => setView('list')} className={cn('grid size-8 place-items-center rounded-md transition', view === 'list' ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground')} aria-label="List view" aria-pressed={view === 'list'}><List className="size-4" aria-hidden="true" /></button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={cn('mt-4', view === 'grid' ? 'grid gap-4 sm:grid-cols-2 2xl:grid-cols-3' : 'space-y-3')} aria-label="Loading resources">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className={view === 'grid' ? 'h-72 rounded-xl' : 'h-32 rounded-xl'} />)}
        </div>
      ) : error ? (
        <div role="alert" className="mt-4 flex min-h-72 flex-col items-center justify-center rounded-2xl border border-danger/20 bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-danger-soft text-danger"><AlertCircle className="size-5" aria-hidden="true" /></span>
          <h2 className="mt-4 text-base font-semibold text-card-foreground">We couldn’t load the library</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{error}</p>
          <Button className="mt-5" onClick={() => setRetry((value) => value + 1)}>Try again</Button>
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className={cn('mt-4', view === 'grid' ? 'grid gap-4 sm:grid-cols-2 2xl:grid-cols-3' : 'space-y-3')}>
            {data.items.map((resource) => <ResourceCard key={resource.id} resource={resource} view={view} courseId={courseId || undefined} />)}
          </div>
          {data.pages > 1 && (
            <nav className="mt-6 flex items-center justify-between rounded-xl border border-border bg-card p-3 shadow-sm" aria-label="Resource pagination">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setParam('page', String(data.page - 1))}>Previous</Button>
              <p className="text-xs font-medium text-muted-foreground">Page <span className="text-foreground">{data.page}</span> of {data.pages}</p>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setParam('page', String(data.page + 1))}>Next</Button>
            </nav>
          )}
        </>
      ) : (
        <div className="mt-4 flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><Search className="size-5" aria-hidden="true" /></span>
          <h2 className="mt-4 text-base font-semibold text-card-foreground">No resources match your current filters</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Try a broader keyword or remove one of your filters.</p>
          {hasFilters && <Button variant="secondary" className="mt-5" onClick={clearFilters}>Clear filters</Button>}
        </div>
      )}
    </div>
  )
}
