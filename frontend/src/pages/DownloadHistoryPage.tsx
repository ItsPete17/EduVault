import {
  AlertCircle,
  BookOpenText,
  CalendarClock,
  Download,
  FileQuestion,
  FileText,
  Search,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { getDownloadHistory } from '@/services/download-history'
import type {
  DownloadHistoryPage as HistoryPage,
  DownloadHistorySort,
} from '@/types/resource'

const formatDateTime = (value: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = units[0]
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024
    unit = units[index]
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`
}

const selectClassName = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-card-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

export function DownloadHistoryPage() {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<DownloadHistorySort>('newest')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<HistoryPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const debouncedQuery = useDebouncedValue(query)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getDownloadHistory({
      search: debouncedQuery.trim() || undefined,
      sort,
      page,
      size: 12,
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
  }, [debouncedQuery, page, sort])

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Personal activity</p>
          <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Download history</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Return to resources and files you have previously requested from EduVault.</p>
        </div>
        <div className="rounded-xl border border-primary/15 bg-primary-soft px-4 py-3 text-sm text-primary"><strong>{data?.total ?? '—'}</strong> recorded {data?.total === 1 ? 'download' : 'downloads'}</div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 shadow-soft" aria-label="Download history controls">
        <div className="grid gap-3 sm:grid-cols-[minmax(240px,1fr)_180px]">
          <div className="relative">
            <label htmlFor="history-search" className="sr-only">Search download history</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="history-search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search resource or filename…" className="pl-9" />
          </div>
          <label><span className="sr-only">Sort download history</span><select value={sort} onChange={(event) => { setSort(event.target.value as DownloadHistorySort); setPage(1) }} className={`${selectClassName} w-full`}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        </div>
      </section>

      {error && <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {error}</div>}

      {loading ? (
        <div className="space-y-3" aria-label="Loading download history">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-32 rounded-xl" />)}</div>
      ) : data && data.items.length > 0 ? (
        <div className="space-y-3">
          {data.items.map((item) => {
            const resourceAvailable = item.resource.status === 'approved'
            return (
              <article key={item.id} className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">{item.file ? <FileText className="size-5" aria-hidden="true" /> : <FileQuestion className="size-5" aria-hidden="true" />}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone="primary">{item.resource.subject.code}</Badge><Badge>{item.resource.category.name}</Badge>{!resourceAvailable && <Badge tone="neutral">No longer public</Badge>}</div>
                    {resourceAvailable ? <Link to={`/resources/${item.resource.id}`} className="mt-2 block truncate text-[15px] font-semibold text-card-foreground hover:text-primary">{item.resource.title}</Link> : <p className="mt-2 truncate text-[15px] font-semibold text-card-foreground">{item.resource.title}</p>}
                    <p className="mt-1 truncate text-xs text-muted-foreground">{item.file ? `${item.file.originalFilename} · ${item.file.extension.toUpperCase()} · ${formatSize(item.file.fileSize)}` : 'The original attachment has since been removed.'}</p>
                    <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><CalendarClock className="size-3.5" aria-hidden="true" /> {formatDateTime(item.downloadedAt)}</p>
                  </div>
                  {resourceAvailable && <Button asChild variant="secondary" size="sm"><Link to={`/resources/${item.resource.id}`}><BookOpenText aria-hidden="true" /> View resource</Link></Button>}
                </div>
              </article>
            )
          })}
          {data.pages > 1 && (
            <nav className="flex items-center justify-between rounded-xl border border-border bg-card p-3" aria-label="Download history pagination">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span className="text-xs text-muted-foreground">Page {data.page} of {data.pages}</span>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </nav>
          )}
        </div>
      ) : (
        <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><Download className="size-5" aria-hidden="true" /></span>
          <h3 className="mt-4 text-base font-semibold text-card-foreground">{query ? 'No downloads match this search' : 'No downloads yet'}</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{query ? 'Try a resource title or filename with fewer terms.' : 'Resources you download will appear here.'}</p>
          <Button asChild className="mt-5"><Link to="/library"><Search aria-hidden="true" /> Browse library</Link></Button>
        </div>
      )}
    </div>
  )
}
