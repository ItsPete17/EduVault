import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookOpenText,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  FolderTree,
  Search,
  ShieldCheck,
  SquarePlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { CourseDashboard } from '@/components/courses/course-dashboard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'
import {
  getAdminAnalytics,
  getLecturerAnalytics,
  getPersonalAnalytics,
} from '@/services/analytics'
import { getDownloadHistory } from '@/services/download-history'
import { getResources } from '@/services/resources'
import { getViewHistory } from '@/services/view-history'
import type {
  AdminAnalytics,
  DownloadHistoryItem,
  DownloadHistoryPage,
  LearningResource,
  PersonalAnalytics,
  RankedResource,
  ResourceEngagementAnalytics,
  ViewHistoryItem,
  ViewHistoryPage,
} from '@/types/resource'

type Stat = {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  tone: string
}

const number = (value: number | undefined) => value === undefined
  ? '—'
  : value.toLocaleString()

function IntegrationCard() {
  const health = useHealth()
  const connected = health.status === 'connected'
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={cn('grid size-10 place-items-center rounded-lg', connected ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}><CheckCircle2 className="size-5" aria-hidden="true" /></span>
          <div><h2 className="text-sm font-semibold text-card-foreground">Catalog connection</h2><p className="mt-0.5 text-xs text-muted-foreground">{health.status === 'loading' ? 'Checking backend connection…' : connected ? `${health.data.service} is serving live engagement data.` : 'Start the NestJS backend to connect the PostgreSQL catalog.'}</p></div>
        </div>
        <Badge tone={connected ? 'success' : 'neutral'}>{health.status === 'loading' ? 'Checking' : connected ? 'Connected' : 'Offline'}</Badge>
      </div>
    </div>
  )
}

function StatGrid({ stats, loading }: { stats: Stat[]; loading: boolean }) {
  if (loading) return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-44 rounded-xl" />)}</div>
  return (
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
  )
}

function RecentApproved({ resources, loading }: { resources: LearningResource[]; loading: boolean }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><div><h2 className="text-sm font-semibold text-card-foreground">Recently approved</h2><p className="mt-0.5 text-xs text-muted-foreground">New learning materials in the public library</p></div><Button asChild variant="ghost" size="sm"><Link to="/library">View all <ArrowRight aria-hidden="true" /></Link></Button></div>
      {loading ? <div className="space-y-3 p-5">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-16 rounded-lg" />)}</div> : resources.length ? <div className="divide-y divide-border">{resources.map((resource) => <Link key={resource.id} to={`/resources/${resource.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-muted/35"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FileText className="size-[18px]" aria-hidden="true" /></span><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-card-foreground">{resource.title}</h3><p className="mt-1 truncate text-xs text-muted-foreground">{resource.subject.name} · {resource.uploader.fullName}</p></div><Badge className="hidden sm:inline-flex">{resource.category.name}</Badge></Link>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">No approved resources are available yet.</p>}
    </section>
  )
}

function PersonalActivity({
  title,
  description,
  icon: Icon,
  items,
  kind,
}: {
  title: string
  description: string
  icon: LucideIcon
  items: DownloadHistoryItem[] | ViewHistoryItem[]
  kind: 'download' | 'view'
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><div><h2 className="text-sm font-semibold text-card-foreground">{title}</h2><p className="mt-0.5 text-xs text-muted-foreground">{description}</p></div><Button asChild variant="ghost" size="sm"><Link to="/download-history">View all <ArrowRight aria-hidden="true" /></Link></Button></div>
      {items.length ? <div className="divide-y divide-border">{items.map((item) => {
        const resource = item.resource
        const download = kind === 'download' ? item as DownloadHistoryItem : null
        const available = resource?.status === 'approved' && (!download || download.available)
        const label = download ? download.snapshot?.resourceTitle ?? 'Historical details unavailable' : resource?.title ?? 'Resource details are private'
        const detail = download ? download.snapshot?.originalFilename ?? 'Historical file details unavailable' : resource ? resource.subject.name : 'No longer accessible'
        const row = <><span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', available ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground')}><Icon className="size-4" aria-hidden="true" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-card-foreground">{label}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{detail}</p></div></>
        return available && resource ? <Link key={item.id} to={`/resources/${resource.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-muted/35">{row}</Link> : <div key={item.id} className="flex items-center gap-3 px-5 py-4">{row}</div>
      })}</div> : <div className="p-8 text-center"><Icon className="mx-auto size-5 text-muted-foreground" aria-hidden="true" /><p className="mt-3 text-sm font-semibold text-card-foreground">No activity yet</p><p className="mt-1 text-xs text-muted-foreground">Your personal activity will appear here.</p></div>}
    </section>
  )
}

function RankedList({ title, items, icon: Icon }: { title: string; items: RankedResource[]; icon: LucideIcon }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      <div className="border-b border-border px-5 py-4"><h2 className="text-sm font-semibold text-card-foreground">{title}</h2><p className="mt-0.5 text-xs text-muted-foreground">Aggregate events only—no student identities</p></div>
      {items.length ? <ol className="divide-y divide-border">{items.map((resource, index) => <li key={resource.id} className="flex items-center gap-3 px-5 py-4"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-card-foreground">{resource.title}</p><p className="mt-1 text-[11px] capitalize text-muted-foreground">{resource.status}</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary"><Icon className="size-3.5" aria-hidden="true" /> {resource.count}</span></li>)}</ol> : <p className="p-8 text-center text-sm text-muted-foreground">No engagement events yet.</p>}
    </section>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const [resources, setResources] = useState<LearningResource[]>([])
  const [personal, setPersonal] = useState<PersonalAnalytics | null>(null)
  const [lecturer, setLecturer] = useState<ResourceEngagementAnalytics | null>(null)
  const [admin, setAdmin] = useState<AdminAnalytics | null>(null)
  const [downloads, setDownloads] = useState<DownloadHistoryItem[]>([])
  const [views, setViews] = useState<ViewHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const firstName = user?.fullName.split(' ')[0] ?? 'there'
  const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

  useEffect(() => {
    if (!user) return
    let active = true
    setLoading(true)
    setError(null)
    const recent = getResources({ size: 4 })
    const roleRequest = user.role === 'student'
      ? Promise.all([
          getPersonalAnalytics(),
          getDownloadHistory({ size: 4, sort: 'newest' }),
          getViewHistory({ size: 4, sort: 'newest' }),
        ])
      : user.role === 'lecturer'
        ? getLecturerAnalytics()
        : getAdminAnalytics()
    Promise.all([recent, roleRequest])
      .then(([recentResult, roleResult]) => {
        if (!active) return
        setResources(recentResult.items)
        if (user.role === 'student') {
          const [summary, downloadPage, viewPage] = roleResult as [
            PersonalAnalytics,
            DownloadHistoryPage,
            ViewHistoryPage,
          ]
          setPersonal(summary)
          setDownloads(downloadPage.items)
          setViews(viewPage.items)
        } else if (user.role === 'lecturer') setLecturer(roleResult as ResourceEngagementAnalytics)
        else setAdmin(roleResult as AdminAnalytics)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshKey, user])

  const stats: Stat[] = user?.role === 'student'
    ? [
        { label: 'Saved resources', value: number(personal?.savedResources), detail: 'Currently approved and available', icon: Bookmark, tone: 'bg-primary-soft text-primary' },
        { label: 'Total downloads', value: number(personal?.totalDownloads), detail: `${number(personal?.downloadsThisMonth)} this UTC month`, icon: Download, tone: 'bg-success-soft text-success' },
        { label: 'Resource views', value: number(personal?.totalViews), detail: `${number(personal?.viewsThisMonth)} this UTC month`, icon: Eye, tone: 'bg-warning-soft text-warning' },
        { label: 'Private access', value: 'Secure', detail: 'Backend-authorized resources and files', icon: ShieldCheck, tone: 'bg-muted text-muted-foreground' },
      ]
    : user?.role === 'lecturer'
      ? [
          { label: 'My resources', value: number(lecturer?.resources.total), detail: `${number(lecturer?.resources.pending)} pending · ${number(lecturer?.resources.rejected)} rejected`, icon: BookOpenText, tone: 'bg-primary-soft text-primary' },
          { label: 'Approved', value: number(lecturer?.resources.approved), detail: 'Visible in the public library', icon: CheckCircle2, tone: 'bg-success-soft text-success' },
          { label: 'Downloads', value: number(lecturer?.totalDownloads), detail: `${number(lecturer?.downloadsThisMonth)} this UTC month`, icon: Download, tone: 'bg-warning-soft text-warning' },
          { label: 'Views', value: number(lecturer?.totalViews), detail: `${number(lecturer?.viewsThisMonth)} this UTC month`, icon: Eye, tone: 'bg-muted text-muted-foreground' },
        ]
      : [
          { label: 'Pending review', value: number(admin?.resources.pending), detail: 'Awaiting an administrator decision', icon: ClipboardCheck, tone: 'bg-warning-soft text-warning' },
          { label: 'Approved', value: number(admin?.resources.approved), detail: `${number(admin?.resources.total)} resources across all states`, icon: CheckCircle2, tone: 'bg-success-soft text-success' },
          { label: 'Downloads', value: number(admin?.totalDownloads), detail: `${number(admin?.downloadsThisMonth)} this UTC month`, icon: Download, tone: 'bg-primary-soft text-primary' },
          { label: 'Views', value: number(admin?.totalViews), detail: `${number(admin?.viewsThisMonth)} this UTC month`, icon: Eye, tone: 'bg-muted text-muted-foreground' },
        ]

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-primary">{today}</p><h2 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Welcome back, {firstName}.</h2><p className="mt-2 text-sm text-muted-foreground">Real resource and engagement signals for your role.</p></div><Button asChild><Link to={user?.role === 'admin' ? '/admin/reviews' : user?.role === 'lecturer' ? '/resources/new' : '/library'}>{user?.role === 'admin' ? <ClipboardCheck aria-hidden="true" /> : user?.role === 'lecturer' ? <SquarePlus aria-hidden="true" /> : <Search aria-hidden="true" />} {user?.role === 'admin' ? 'Open review queue' : user?.role === 'lecturer' ? 'Create resource' : 'Browse resources'}</Link></Button></section>

      <StatGrid stats={stats} loading={loading} />
      <CourseDashboard />
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5"><div><h2 className="text-sm font-semibold">Ask EduVault</h2><p className="mt-1 text-xs text-muted-foreground">Your next class, study suggestions and grounded explanations.</p></div><Button asChild variant="secondary"><Link to="/assistant">Open assistant</Link></Button></section>
      {error && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger sm:flex-row sm:items-center" role="alert">
          <span className="flex items-start gap-3"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>Try again</Button>
        </div>
      )}
      <IntegrationCard />

      {user?.role === 'student' ? (
        <><div className="grid gap-6 xl:grid-cols-[1.35fr_0.85fr]"><RecentApproved resources={resources} loading={loading} /><PersonalActivity title="Recently viewed" description="Accessible details you opened" icon={Eye} items={views} kind="view" /></div><PersonalActivity title="Recently downloaded" description="Your explicit file-transfer history" icon={Download} items={downloads} kind="download" /></>
      ) : user?.role === 'lecturer' ? (
        <><div className="grid gap-6 xl:grid-cols-2"><RankedList title="Most downloaded resources" items={lecturer?.topDownloaded ?? []} icon={Download} /><RankedList title="Most viewed resources" items={lecturer?.topViewed ?? []} icon={Eye} /></div><section className="rounded-xl border border-border bg-card p-5 shadow-soft"><h2 className="text-sm font-semibold text-card-foreground">Lecturer actions</h2><div className="mt-4 flex flex-wrap gap-2"><Button asChild variant="secondary"><Link to="/my-resources"><BookOpenText aria-hidden="true" /> Manage my resources</Link></Button><Button asChild variant="secondary"><Link to="/resources/new"><SquarePlus aria-hidden="true" /> Create resource</Link></Button><Button asChild variant="secondary"><Link to="/saved-resources"><Bookmark aria-hidden="true" /> Saved resources</Link></Button></div></section></>
      ) : (
        <><section className="rounded-xl border border-warning/20 bg-warning-soft p-5"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="text-xs font-bold uppercase tracking-wider text-warning">Operational priority</p><h2 className="mt-2 text-lg font-semibold text-card-foreground">{number(admin?.resources.pending)} resources await review</h2><p className="mt-1 text-sm text-muted-foreground">Engagement analytics complement the approval workflow; they do not replace it.</p></div><Button asChild><Link to="/admin/reviews"><ClipboardCheck aria-hidden="true" /> Review queue</Link></Button></div></section><div className="grid gap-6 xl:grid-cols-2"><RankedList title="Most downloaded approved resources" items={admin?.topDownloaded ?? []} icon={Download} /><RankedList title="Most viewed approved resources" items={admin?.topViewed ?? []} icon={Eye} /></div><section className="grid gap-4 rounded-xl border border-border bg-card p-5 shadow-soft sm:grid-cols-2 lg:grid-cols-4"><div><UsersRound className="size-5 text-primary" aria-hidden="true" /><p className="mt-3 text-2xl font-bold text-card-foreground">{number(admin?.accounts.total)}</p><p className="text-xs text-muted-foreground">Account records by role</p></div><div><p className="text-sm font-semibold text-card-foreground">{number(admin?.accounts.student)}</p><p className="mt-1 text-xs text-muted-foreground">Students</p></div><div><p className="text-sm font-semibold text-card-foreground">{number(admin?.accounts.lecturer)}</p><p className="mt-1 text-xs text-muted-foreground">Lecturers</p></div><div><p className="text-sm font-semibold text-card-foreground">{number(admin?.accounts.admin)}</p><p className="mt-1 text-xs text-muted-foreground">Administrators</p></div></section><div className="flex flex-wrap gap-2"><Button asChild variant="secondary"><Link to="/admin/catalog"><FolderTree aria-hidden="true" /> Catalog management</Link></Button><Button asChild variant="secondary"><Link to="/saved-resources"><Bookmark aria-hidden="true" /> Saved resources</Link></Button></div></>
      )}
    </div>
  )
}
