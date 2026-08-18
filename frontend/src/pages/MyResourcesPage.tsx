import {
  AlertCircle,
  Archive,
  BookOpenText,
  CalendarDays,
  Edit3,
  Plus,
  Search,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { archiveResource, getResources } from '@/services/resources'
import type { ResourcePage, ResourceStatus } from '@/types/resource'

const statusTone: Record<ResourceStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  archived: 'neutral',
}

const statusLabel: Record<ResourceStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  archived: 'Archived',
}

const statusOptions: Array<{ label: string; value: ResourceStatus | 'all' }> = [
  { label: 'All', value: 'all' },
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Archived', value: 'archived' },
]

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric',
}).format(new Date(value))

export function MyResourcesPage() {
  const location = useLocation()
  const [status, setStatus] = useState<ResourceStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ResourcePage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>((location.state as { message?: string } | null)?.message ?? null)
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [archivingId, setArchivingId] = useState<number | null>(null)
  const [refresh, setRefresh] = useState(0)
  const debouncedQuery = useDebouncedValue(query)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getResources({
      search: debouncedQuery.trim() || undefined,
      status: status === 'all' ? undefined : status,
      page,
      size: 10,
    }, 'mine')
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
  }, [debouncedQuery, page, refresh, status])

  const changeStatus = (nextStatus: ResourceStatus | 'all') => {
    setStatus(nextStatus)
    setPage(1)
  }

  const handleArchive = async (resourceId: number) => {
    setArchivingId(resourceId)
    setError(null)
    try {
      await archiveResource(resourceId)
      setNotice('Resource archived. It is no longer visible in the public library.')
      setConfirmId(null)
      setRefresh((value) => value + 1)
    } catch (archiveError) {
      setError((archiveError as Error).message)
    } finally {
      setArchivingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Lecturer workspace</p>
          <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">My resources</h2>
          <p className="mt-2 text-sm text-muted-foreground">Create metadata, follow review status, and maintain your own learning resources.</p>
        </div>
        <Button asChild><Link to="/resources/new"><Plus aria-hidden="true" /> Create resource</Link></Button>
      </section>

      {notice && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success" role="status">
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">Dismiss</button>
        </div>
      )}

      <section className="rounded-xl border border-border bg-card p-4 shadow-soft">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" aria-label="Filter resources by status">
            {statusOptions.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => changeStatus(item.value)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${status === item.value ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
                aria-pressed={status === item.value}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-72">
            <label htmlFor="my-resource-search" className="sr-only">Search my resources</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="my-resource-search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search your resources..." className="pl-9" />
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-label="Loading your resources">
          {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-36 rounded-xl" />)}
        </div>
      ) : data && data.items.length > 0 ? (
        <div className="space-y-3">
          {data.items.map((resource) => (
            <article key={resource.id} className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><BookOpenText className="size-5" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone[resource.status]}>{statusLabel[resource.status]}</Badge>
                    <span className="text-[11px] font-semibold text-muted-foreground">{resource.subject.code} · {resource.category.name}</span>
                  </div>
                  <Link to={`/resources/${resource.id}`} className="mt-2 block truncate text-[15px] font-semibold text-card-foreground hover:text-primary">{resource.title}</Link>
                  <p className="mt-1 line-clamp-1 text-xs leading-5 text-muted-foreground">{resource.description || 'No description provided.'}</p>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><CalendarDays className="size-3" aria-hidden="true" /> Updated {formatDate(resource.updatedAt)}</p>
                  {resource.status === 'rejected' && resource.rejectionReason && (
                    <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-5 text-danger"><strong>Review feedback:</strong> {resource.rejectionReason}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {resource.status !== 'archived' && <Button asChild variant="secondary" size="sm"><Link to={`/resources/${resource.id}/edit`}><Edit3 aria-hidden="true" /> {resource.status === 'rejected' ? 'Edit and resubmit' : 'Edit'}</Link></Button>}
                  {resource.status !== 'archived' && confirmId !== resource.id && (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(resource.id)}><Archive aria-hidden="true" /> Archive</Button>
                  )}
                </div>
              </div>
              {confirmId === resource.id && (
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-warning/20 bg-warning-soft p-3 sm:flex-row sm:items-center">
                  <p className="text-xs leading-5 text-warning">Archive this resource? Lecturers cannot restore archived content.</p>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(null)} disabled={archivingId === resource.id}>Cancel</Button>
                    <Button size="sm" onClick={() => handleArchive(resource.id)} disabled={archivingId === resource.id}>{archivingId === resource.id ? 'Archiving…' : 'Confirm archive'}</Button>
                  </div>
                </div>
              )}
            </article>
          ))}
          {data.pages > 1 && (
            <nav className="flex items-center justify-between rounded-xl border border-border bg-card p-3" aria-label="My resources pagination">
              <Button variant="secondary" size="sm" disabled={data.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span className="text-xs text-muted-foreground">Page {data.page} of {data.pages}</span>
              <Button variant="secondary" size="sm" disabled={data.page >= data.pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </nav>
          )}
        </div>
      ) : (
        <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><BookOpenText className="size-5" aria-hidden="true" /></span>
          <h3 className="mt-4 text-base font-semibold text-card-foreground">{status === 'all' && !query ? "You haven't created any learning resources yet" : 'No resources match this view'}</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{status === 'all' && !query ? 'Create your first metadata record to get started.' : 'Try another status or a broader search.'}</p>
          {status === 'all' && !query && <Button asChild className="mt-5"><Link to="/resources/new"><Plus aria-hidden="true" /> Create resource</Link></Button>}
        </div>
      )}
    </div>
  )
}
