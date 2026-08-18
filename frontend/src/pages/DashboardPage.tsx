import {
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  FileText,
  FolderTree,
  History,
  Search,
  ShieldCheck,
  SquarePlus,
  XCircle,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'
import { getDownloadHistory } from '@/services/download-history'
import { getResourceStats } from '@/services/reviews'
import { getResources } from '@/services/resources'
import type { DownloadHistoryItem, LearningResource, ResourceStats } from '@/types/resource'

function IntegrationCard() {
  const health = useHealth()
  const connected = health.status === 'connected'

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={cn('grid size-10 place-items-center rounded-lg', connected ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}>
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-card-foreground">Catalog connection</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {health.status === 'loading' ? 'Checking backend connection…' : connected ? `${health.data.service} is serving live resource data.` : 'Start the FastAPI backend to connect the PostgreSQL catalog.'}
            </p>
          </div>
        </div>
        <Badge tone={connected ? 'success' : 'neutral'}>{health.status === 'loading' ? 'Checking' : connected ? 'Connected' : 'Offline'}</Badge>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const [resources, setResources] = useState<LearningResource[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [resourceStats, setResourceStats] = useState<ResourceStats | null>(null)
  const [downloads, setDownloads] = useState<DownloadHistoryItem[]>([])
  const [downloadTotal, setDownloadTotal] = useState<number | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const firstName = user?.fullName.split(' ')[0] ?? 'there'
  const today = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())

  useEffect(() => {
    let active = true
    const statsRequest = user?.role === 'admin' || user?.role === 'lecturer'
      ? getResourceStats()
      : Promise.resolve(null)
    Promise.all([getResources({ size: 4 }), statsRequest])
      .then(([result, statsResult]) => {
        if (!active) return
        setResources(result.items)
        setTotal(result.total)
        setResourceStats(statsResult)
      })
      .catch(() => {
        if (active) setTotal(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [user?.role])

  useEffect(() => {
    if (!user) return
    let active = true
    setHistoryLoading(true)
    getDownloadHistory({ size: 4, sort: 'newest' })
      .then((result) => {
        if (!active) return
        setDownloads(result.items)
        setDownloadTotal(result.total)
      })
      .catch(() => {
        if (active) setDownloadTotal(null)
      })
      .finally(() => {
        if (active) setHistoryLoading(false)
      })
    return () => { active = false }
  }, [user])

  const realValue = (value: number | undefined) => value === undefined ? '—' : value.toLocaleString()
  const stats = user?.role === 'admin'
    ? [
        { label: 'Pending review', value: realValue(resourceStats?.pending), detail: 'Waiting for an admin decision', icon: ClipboardCheck, tone: 'bg-warning-soft text-warning' },
        { label: 'Approved', value: realValue(resourceStats?.approved), detail: 'Visible in the public library', icon: CheckCircle2, tone: 'bg-success-soft text-success' },
        { label: 'Rejected', value: realValue(resourceStats?.rejected), detail: 'Returned with feedback', icon: XCircle, tone: 'bg-danger-soft text-danger' },
        { label: 'All records', value: realValue(resourceStats?.total), detail: 'Includes archived resources', icon: FolderTree, tone: 'bg-primary-soft text-primary' },
      ]
    : user?.role === 'lecturer'
      ? [
          { label: 'Pending review', value: realValue(resourceStats?.pending), detail: 'Your submissions awaiting review', icon: FileClock, tone: 'bg-warning-soft text-warning' },
          { label: 'Approved', value: realValue(resourceStats?.approved), detail: 'Your published resources', icon: CheckCircle2, tone: 'bg-success-soft text-success' },
          { label: 'Rejected', value: realValue(resourceStats?.rejected), detail: 'Your resources needing changes', icon: XCircle, tone: 'bg-danger-soft text-danger' },
          { label: 'My resources', value: realValue(resourceStats?.total), detail: 'All of your resource records', icon: BookOpenText, tone: 'bg-primary-soft text-primary' },
        ]
      : [
          { label: 'Downloads', value: downloadTotal === null ? '—' : downloadTotal.toLocaleString(), detail: 'Your authorized file requests', icon: History, tone: 'bg-primary-soft text-primary' },
          { label: 'Approved resources', value: total === null ? '—' : total.toLocaleString(), detail: 'Live public catalog', icon: BookOpenText, tone: 'bg-success-soft text-success' },
          { label: 'Private attachments', value: 'Secure', detail: 'Authorized downloads only', icon: FileClock, tone: 'bg-warning-soft text-warning' },
          { label: 'Your access', value: 'Student', detail: 'Backend-authorized role', icon: ShieldCheck, tone: 'bg-muted text-muted-foreground' },
        ]

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">{today}</p>
          <h2 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Welcome back, {firstName}.</h2>
          <p className="mt-2 text-sm text-muted-foreground">Your role-aware learning-resource workspace is ready.</p>
        </div>
        <Button asChild><Link to="/library"><Search aria-hidden="true" /> Browse resources</Link></Button>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Dashboard summary">
        {stats.map(({ label, value, detail, icon: Icon, tone }) => (
          <article key={label} className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <span className={cn('grid size-10 place-items-center rounded-lg', tone)}><Icon className="size-5" aria-hidden="true" /></span>
            <p className="mt-5 text-2xl font-bold tracking-[-0.03em] text-card-foreground">{value}</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-3 text-[11px] text-muted-foreground">{detail}</p>
          </article>
        ))}
      </section>

      <IntegrationCard />

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.75fr]">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div><h2 className="text-sm font-semibold text-card-foreground">Recently approved</h2><p className="mt-0.5 text-xs text-muted-foreground">Live metadata from the public library</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/library">View all <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
          {loading ? (
            <div className="space-y-px p-5">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="mb-3 h-16 rounded-lg" />)}</div>
          ) : resources.length ? (
            <div className="divide-y divide-border">
              {resources.map((resource) => (
                <Link key={resource.id} to={`/resources/${resource.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-muted/35">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FileText className="size-[18px]" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-card-foreground">{resource.title}</h3><p className="mt-1 truncate text-xs text-muted-foreground">{resource.subject.name} · {resource.uploader.fullName}</p></div>
                  <Badge className="hidden sm:inline-flex">{resource.category.name}</Badge>
                </Link>
              ))}
            </div>
          ) : (
            <p className="p-8 text-center text-sm leading-6 text-muted-foreground">No approved resources are available yet.</p>
          )}
        </section>

        {user?.role === 'student' ? (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <div className="flex items-center justify-between border-b border-border px-5 py-4"><div><h2 className="text-sm font-semibold text-card-foreground">Recently downloaded</h2><p className="mt-0.5 text-xs text-muted-foreground">Your personal transfer history</p></div><Button asChild variant="ghost" size="sm"><Link to="/download-history">View all <ArrowRight aria-hidden="true" /></Link></Button></div>
          {historyLoading ? <div className="space-y-3 p-5">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-14 rounded-lg" />)}</div> : downloads.length ? <div className="divide-y divide-border">{downloads.map((item) => item.resource.status === 'approved' ? <Link key={item.id} to={`/resources/${item.resource.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-muted/35"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FileText className="size-4" aria-hidden="true" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-card-foreground">{item.resource.title}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{item.file?.originalFilename ?? 'Attachment removed'}</p></div></Link> : <div key={item.id} className="flex items-center gap-3 px-5 py-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><FileText className="size-4" aria-hidden="true" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-card-foreground">{item.resource.title}</p><p className="mt-1 text-[11px] text-muted-foreground">No longer public</p></div></div>)}</div> : <div className="p-8 text-center"><History className="mx-auto size-5 text-muted-foreground" aria-hidden="true" /><p className="mt-3 text-sm font-semibold text-card-foreground">No downloads yet</p><p className="mt-1 text-xs text-muted-foreground">Your recent files will appear here.</p></div>}
        </section>
        ) : (
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-sm font-semibold text-card-foreground">Quick actions</h2>
          <p className="mt-1 text-xs text-muted-foreground">Actions available for your current role</p>
          <div className="mt-4 grid gap-2">
            <Button asChild variant="secondary" className="justify-start"><Link to="/library"><Search aria-hidden="true" /> Search the library</Link></Button>
            <Button asChild variant="secondary" className="justify-start"><Link to="/download-history"><History aria-hidden="true" /> Download history</Link></Button>
            {user?.role === 'lecturer' && <Button asChild variant="secondary" className="justify-start"><Link to="/resources/new"><SquarePlus aria-hidden="true" /> Create resource metadata</Link></Button>}
            {user?.role === 'lecturer' && <Button asChild variant="secondary" className="justify-start"><Link to="/my-resources"><BookOpenText aria-hidden="true" /> Manage my resources</Link></Button>}
            {user?.role === 'admin' && <Button asChild variant="secondary" className="justify-start"><Link to="/admin/catalog"><FolderTree aria-hidden="true" /> Manage catalog</Link></Button>}
            {user?.role === 'admin' && <Button asChild variant="secondary" className="justify-start"><Link to="/admin/reviews"><ClipboardCheck aria-hidden="true" /> Review pending resources</Link></Button>}
          </div>
        </section>
        )}
      </div>
    </div>
  )
}
