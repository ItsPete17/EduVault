import {
  AlertCircle,
  Bookmark,
  BookmarkX,
  BookOpenText,
  CalendarClock,
  Search,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { getSavedResources, removeSavedResource } from '@/services/saved-resources'
import type {
  EngagementSort,
  SavedResourcePage as SavedPage,
} from '@/types/resource'

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))

const selectClassName = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-card-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

export function SavedResourcesPage() {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<EngagementSort>('newest')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<SavedPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const debouncedQuery = useDebouncedValue(query)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getSavedResources({
      search: debouncedQuery.trim() || undefined,
      sort,
      page,
      size: 12,
    })
      .then((result) => {
        if (!active) return
        setData(result)
        if (result.pages > 0 && page > result.pages) setPage(result.pages)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [debouncedQuery, page, refresh, sort])

  const remove = async (resourceId: number) => {
    setRemovingId(resourceId)
    setError(null)
    try {
      await removeSavedResource(resourceId)
      setRefresh((value) => value + 1)
    } catch (requestError) {
      setError((requestError as Error).message)
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Personal collection</p>
          <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Saved resources</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Keep approved learning materials close without changing their publication or review status.</p>
        </div>
        <div className="rounded-xl border border-primary/15 bg-primary-soft px-4 py-3 text-sm text-primary"><strong>{data?.total ?? '—'}</strong> available {data?.total === 1 ? 'resource' : 'resources'}</div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 shadow-soft" aria-label="Saved resource controls">
        <div className="grid gap-3 sm:grid-cols-[minmax(240px,1fr)_180px]">
          <div className="relative">
            <label htmlFor="saved-search" className="sr-only">Search saved resources</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="saved-search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search saved titles…" className="pl-9" />
          </div>
          <label><span className="sr-only">Sort saved resources</span><select value={sort} onChange={(event) => { setSort(event.target.value as EngagementSort); setPage(1) }} className={`${selectClassName} w-full`}><option value="newest">Recently saved</option><option value="oldest">Oldest saved</option></select></label>
        </div>
      </section>

      {error && <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {error}</div>}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading saved resources">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-64 rounded-xl" />)}</div>
      ) : data && data.items.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.items.map((item) => (
              <article key={item.id} className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-soft">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><Bookmark className="size-4" aria-hidden="true" /></span>
                  <div className="flex flex-wrap justify-end gap-1.5"><Badge tone="primary">{item.resource.subject.code}</Badge><Badge>{item.resource.category.name}</Badge></div>
                </div>
                <h3 className="mt-5 line-clamp-2 text-base font-semibold leading-6 text-card-foreground">{item.resource.title}</h3>
                <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">{item.resource.description || 'No description provided.'}</p>
                <div className="mt-4 space-y-1.5 border-t border-border pt-4 text-[11px] text-muted-foreground">
                  <p>{item.resource.uploader.fullName}</p>
                  <p className="flex items-center gap-1.5"><CalendarClock className="size-3.5" aria-hidden="true" /> Saved {formatDate(item.savedAt)}</p>
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  <Button asChild size="sm"><Link to={`/resources/${item.resource.id}`}><BookOpenText aria-hidden="true" /> Open resource</Link></Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove(item.resource.id)} disabled={removingId === item.resource.id}><BookmarkX aria-hidden="true" /> {removingId === item.resource.id ? 'Removing…' : 'Remove saved'}</Button>
                </div>
              </article>
            ))}
          </div>
          {data.pages > 1 && (
            <nav className="flex items-center justify-between rounded-xl border border-border bg-card p-3" aria-label="Saved resource pagination">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span className="text-xs text-muted-foreground">Page {data.page} of {data.pages}</span>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </nav>
          )}
        </>
      ) : (
        <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><Bookmark className="size-5" aria-hidden="true" /></span>
          <h3 className="mt-4 text-base font-semibold text-card-foreground">{query ? 'No saved resources match this search' : 'No saved resources yet'}</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{query ? 'Try a shorter title search.' : 'Save useful materials from the Library so you can find them again quickly.'}</p>
          <Button asChild className="mt-5"><Link to="/library"><Search aria-hidden="true" /> Browse library</Link></Button>
        </div>
      )}
    </div>
  )
}
