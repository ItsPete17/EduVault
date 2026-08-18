import {
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  FileClock,
  FileText,
  FolderTree,
  Search,
  ShieldCheck,
  SquarePlus,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'
import { getResources } from '@/services/resources'
import type { LearningResource } from '@/types/resource'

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
  const [loading, setLoading] = useState(true)
  const firstName = user?.fullName.split(' ')[0] ?? 'there'
  const today = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())

  useEffect(() => {
    let active = true
    getResources({ size: 4 })
      .then((result) => {
        if (!active) return
        setResources(result.items)
        setTotal(result.total)
      })
      .catch(() => {
        if (active) setTotal(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const stats = [
    { label: 'Approved resources', value: total === null ? '—' : total.toLocaleString(), detail: 'Live public catalog', icon: BookOpenText, tone: 'bg-primary-soft text-primary' },
    { label: 'Catalog records', value: 'Live', detail: 'PostgreSQL-backed', icon: FolderTree, tone: 'bg-success-soft text-success' },
    { label: 'File attachments', value: 'Phase 4', detail: 'No files are simulated', icon: FileClock, tone: 'bg-warning-soft text-warning' },
    { label: 'Your access', value: user?.role === 'admin' ? 'Admin' : user?.role === 'lecturer' ? 'Lecturer' : 'Student', detail: 'Backend-authorized role', icon: ShieldCheck, tone: 'bg-muted text-muted-foreground' },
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

        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-sm font-semibold text-card-foreground">Quick actions</h2>
          <p className="mt-1 text-xs text-muted-foreground">Actions available for your current role</p>
          <div className="mt-4 grid gap-2">
            <Button asChild variant="secondary" className="justify-start"><Link to="/library"><Search aria-hidden="true" /> Search the library</Link></Button>
            {user?.role === 'lecturer' && <Button asChild variant="secondary" className="justify-start"><Link to="/resources/new"><SquarePlus aria-hidden="true" /> Create resource metadata</Link></Button>}
            {user?.role === 'lecturer' && <Button asChild variant="secondary" className="justify-start"><Link to="/my-resources"><BookOpenText aria-hidden="true" /> Manage my resources</Link></Button>}
            {user?.role === 'admin' && <Button asChild variant="secondary" className="justify-start"><Link to="/admin/catalog"><FolderTree aria-hidden="true" /> Manage catalog</Link></Button>}
          </div>
        </section>
      </div>
    </div>
  )
}
