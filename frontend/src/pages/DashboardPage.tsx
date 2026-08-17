import {
  ArrowRight,
  Bookmark,
  BookOpenText,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Search,
  TrendingUp,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { mockResources } from '@/data/mock-resources'
import { useAuth } from '@/features/auth/auth-context'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'

const stats = [
  { label: 'Available resources', value: '2,480', change: '+86 this month', icon: BookOpenText, tone: 'bg-primary-soft text-primary' },
  { label: 'Downloads this month', value: '36', change: '+12% from July', icon: Download, tone: 'bg-success-soft text-success' },
  { label: 'Saved resources', value: '12', change: '3 added recently', icon: Bookmark, tone: 'bg-warning-soft text-warning' },
  { label: 'Recent activity', value: '18', change: 'Across 5 subjects', icon: Clock3, tone: 'bg-muted text-muted-foreground' },
]

const recentActivity = [
  { title: 'Downloaded REST API Fundamentals', detail: 'Web Development · 18 minutes ago', icon: Download, tone: 'bg-primary-soft text-primary' },
  { title: 'Saved Introduction to Machine Learning', detail: 'Artificial Intelligence · Yesterday', icon: Bookmark, tone: 'bg-warning-soft text-warning' },
  { title: 'Viewed Requirements Analysis Workshop', detail: 'Software Engineering · Aug 15', icon: FileText, tone: 'bg-success-soft text-success' },
]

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
            <h2 className="text-sm font-semibold text-card-foreground">Application foundation</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {health.status === 'loading' ? 'Checking backend connection…' : connected ? `${health.data.service} is responding normally.` : 'Frontend preview is ready; start the backend to connect the API.'}
            </p>
          </div>
        </div>
        <Badge tone={connected ? 'success' : 'neutral'}>{health.status === 'loading' ? 'Checking' : connected ? 'Connected' : 'Local only'}</Badge>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const recentResources = mockResources.slice(0, 4)
  const firstName = user?.fullName.split(' ')[0] ?? 'there'
  const today = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">{today}</p>
          <h2 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Welcome back, {firstName}.</h2>
          <p className="mt-2 text-sm text-muted-foreground">Here’s what’s happening in your learning workspace.</p>
        </div>
        <Button asChild><Link to="/library"><Search aria-hidden="true" /> Browse resources</Link></Button>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Dashboard statistics">
        {stats.map(({ label, value, change, icon: Icon, tone }) => (
          <article key={label} className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <span className={cn('grid size-10 place-items-center rounded-lg', tone)}><Icon className="size-5" aria-hidden="true" /></span>
              {label === 'Downloads this month' && <TrendingUp className="size-4 text-success" aria-hidden="true" />}
            </div>
            <p className="mt-5 text-2xl font-bold tracking-[-0.03em] text-card-foreground">{value}</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-3 text-[11px] text-muted-foreground">{change}</p>
          </article>
        ))}
      </section>

      <IntegrationCard />

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.75fr]">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div><h2 className="text-sm font-semibold text-card-foreground">Recently added</h2><p className="mt-0.5 text-xs text-muted-foreground">Fresh materials from verified lecturers</p></div>
            <Button asChild variant="ghost" size="sm"><Link to="/library">View all <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
          <div className="divide-y divide-border">
            {recentResources.map((resource) => (
              <article key={resource.id} className="flex items-center gap-3 px-5 py-4 transition hover:bg-muted/35">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FileText className="size-[18px]" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-card-foreground">{resource.title}</h3>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{resource.subject} · {resource.uploader}</p>
                </div>
                <div className="hidden text-right sm:block"><Badge>{resource.fileType}</Badge><p className="mt-1.5 text-[11px] text-muted-foreground">{resource.uploadedAt}</p></div>
              </article>
            ))}
          </div>
        </section>

        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <div><h2 className="text-sm font-semibold text-card-foreground">Recent activity</h2><p className="mt-0.5 text-xs text-muted-foreground">Your latest learning actions</p></div>
            <div className="mt-5 space-y-5">
              {recentActivity.map(({ title, detail, icon: Icon, tone }) => (
                <div key={title} className="flex gap-3">
                  <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', tone)}><Icon className="size-3.5" aria-hidden="true" /></span>
                  <div><p className="text-xs font-semibold leading-5 text-card-foreground">{title}</p><p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{detail}</p></div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <h2 className="text-sm font-semibold text-card-foreground">Quick actions</h2>
            <div className="mt-4 grid gap-2">
              <Button asChild variant="secondary" className="justify-start"><Link to="/library"><Search aria-hidden="true" /> Search the library</Link></Button>
              <Button variant="secondary" className="justify-start" disabled><Bookmark aria-hidden="true" /> View saved resources <span className="ml-auto text-[10px] uppercase">Soon</span></Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
