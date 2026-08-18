import {
  ArrowRight,
  BookCheck,
  BookOpenText,
  CheckCircle2,
  FolderKanban,
  GraduationCap,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'

const previewResources = [
  { title: 'ERD and Normalization Guide', subject: 'Database Systems', category: 'Lecture Notes', lecturer: 'Dr. Maya Chen', tone: 'bg-primary-soft text-primary' },
  { title: 'Requirements Analysis', subject: 'Software Engineering', category: 'Slides', lecturer: 'Prof. Daniel Brooks', tone: 'bg-warning-soft text-warning' },
  { title: 'REST API Fundamentals', subject: 'Web Development', category: 'References', lecturer: 'Dr. Aisha Rahman', tone: 'bg-success-soft text-success' },
]

const benefits = [
  { icon: Search, title: 'Find materials faster', description: 'Search approved titles and descriptions, then filter by subject or category.' },
  { icon: BookCheck, title: 'Trusted resources', description: 'A clear review workflow keeps student-facing materials relevant and dependable.' },
  { icon: FolderKanban, title: 'Structured by design', description: 'Subjects, categories, and useful metadata make every resource easy to understand.' },
  { icon: ShieldCheck, title: 'Secure access', description: 'Role-aware foundations prepare the platform for protected uploads and downloads.' },
]

export function LandingPage() {
  const { status } = useAuth()
  const signedIn = status === 'authenticated'

  return (
    <div className="min-h-screen overflow-hidden bg-background">
      <header className="relative z-20 border-b border-border/80 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-18 max-w-[1180px] items-center justify-between px-5 lg:px-8">
          <BrandLogo />
          <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
            <Link className="text-sm font-medium text-muted-foreground transition hover:text-foreground" to="/library">Library</Link>
            <Link className="text-sm font-medium text-muted-foreground transition hover:text-foreground" to="/dashboard">Dashboard</Link>
            <a className="text-sm font-medium text-muted-foreground transition hover:text-foreground" href="#features">Why EduVault</a>
          </nav>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link to={signedIn ? '/dashboard' : '/login'}>{signedIn ? 'Dashboard' : 'Sign in'}</Link></Button>
            <Button asChild className="ml-1"><Link to="/library">Browse library</Link></Button>
          </div>
        </div>
      </header>

      <main>
        <section className="relative border-b border-border/70">
          <div className="landing-grid pointer-events-none absolute inset-0 opacity-75" aria-hidden="true" />
          <div className="pointer-events-none absolute left-[12%] top-10 size-80 rounded-full bg-primary/8 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto grid max-w-[1180px] items-center gap-14 px-5 py-20 md:py-24 lg:grid-cols-[0.92fr_1.08fr] lg:px-8 lg:py-30">
            <div className="max-w-xl">
              <Badge tone="primary" className="mb-5 gap-1.5 px-3 py-1.5">
                <Sparkles className="size-3" aria-hidden="true" /> A smarter academic resource hub
              </Badge>
              <h1 className="text-balance text-[44px] font-bold leading-[1.06] tracking-[-0.045em] text-foreground sm:text-6xl lg:text-[66px]">
                Your university knowledge, <span className="text-primary">organized.</span>
              </h1>
              <p className="mt-6 max-w-[570px] text-[17px] leading-7 text-muted-foreground sm:text-lg">
                One trusted place to discover, manage, and share learning resources—built for students, lecturers, and academic teams.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg"><Link to="/library">Browse Library <ArrowRight aria-hidden="true" /></Link></Button>
                <Button asChild size="lg" variant="secondary"><Link to={signedIn ? '/dashboard' : '/login'}>{signedIn ? 'Open Dashboard' : 'Sign In'}</Link></Button>
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                {['Curated by lecturers', 'Organized by subject', 'Accessible anywhere'].map((item) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="size-4 text-success" aria-hidden="true" /> {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[620px] lg:mx-0">
              <div className="absolute -inset-4 -z-10 rounded-[30px] bg-primary/8 blur-xl" aria-hidden="true" />
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_28px_70px_rgba(15,23,42,0.14)] dark:shadow-[0_28px_70px_rgba(0,0,0,0.34)]">
                <div className="flex items-center justify-between border-b border-border px-5 py-4">
                  <div><p className="text-sm font-semibold text-card-foreground">Resource library</p><p className="mt-0.5 text-xs text-muted-foreground">Approved metadata from the live catalog</p></div>
                  <div className="flex gap-1.5" aria-hidden="true"><span className="size-2 rounded-full bg-danger/70" /><span className="size-2 rounded-full bg-warning/70" /><span className="size-2 rounded-full bg-success/70" /></div>
                </div>
                <div className="grid sm:grid-cols-[150px_1fr]">
                  <div className="hidden border-r border-border bg-muted/50 p-4 sm:block">
                    <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">Collections</p>
                    {['All resources', 'Lecture notes', 'Slides', 'Lab materials'].map((item, index) => (
                      <div key={item} className={`mb-1 rounded-md px-2.5 py-2 text-xs font-medium ${index === 0 ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>{item}</div>
                    ))}
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="mb-4 flex h-10 items-center gap-2 rounded-lg border border-input bg-background px-3 text-xs text-muted-foreground">
                      <Search className="size-3.5" aria-hidden="true" /> Search courses and resources
                      <span className="ml-auto hidden rounded border border-border bg-card px-1.5 py-0.5 text-[10px] sm:inline">⌘ K</span>
                    </div>
                    <div className="space-y-2.5">
                      {previewResources.map(({ title, subject, category, lecturer, tone }) => (
                        <article key={title} className="flex items-center gap-3 rounded-xl border border-border p-3 transition hover:border-primary/30 hover:bg-muted/40">
                          <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}><BookOpenText className="size-[18px]" aria-hidden="true" /></span>
                          <div className="min-w-0 flex-1"><h2 className="truncate text-xs font-semibold text-card-foreground sm:text-sm">{title}</h2><p className="mt-1 truncate text-[11px] text-muted-foreground">{subject} · {category} · {lecturer}</p></div>
                          <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </article>
                      ))}
                    </div>
                    <div className="mt-4 flex items-center justify-between rounded-lg bg-primary-soft px-3 py-2.5">
                      <div className="flex items-center gap-2 text-xs font-medium text-primary"><GraduationCap className="size-4" aria-hidden="true" /> New resources added weekly</div>
                      <span className="text-[11px] font-semibold text-primary">View all</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-[1180px] px-5 py-20 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-primary">Designed for academic work</p>
            <h2 className="mt-3 text-balance text-3xl font-bold tracking-[-0.035em] text-foreground sm:text-[40px]">Everything important, easy to find.</h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">A calm, focused workspace for the materials that support teaching and learning.</p>
          </div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map(({ icon: Icon, title, description }) => (
              <article key={title} className="bg-card p-6 sm:p-7">
                <span className="mb-5 grid size-10 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="size-5" aria-hidden="true" /></span>
                <h3 className="text-[15px] font-semibold text-card-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-border bg-card">
          <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-5 py-12 sm:flex-row sm:items-center lg:px-8">
            <div><h2 className="text-2xl font-bold tracking-[-0.03em] text-card-foreground">Start exploring university resources.</h2><p className="mt-2 text-sm text-muted-foreground">Browse the live PostgreSQL-backed EduVault catalog.</p></div>
            <Button asChild size="lg"><Link to="/library">Explore the library <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1180px] flex-col gap-4 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between lg:px-8">
        <BrandLogo compact />
        <p>© 2026 EduVault. Digital Learning Resource Management System.</p>
      </footer>
    </div>
  )
}
