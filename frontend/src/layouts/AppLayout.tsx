import {
  Bell,
  Bookmark,
  ChevronDown,
  History,
  LayoutDashboard,
  Menu,
  Search,
  UploadCloud,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'

const navigation = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Library', to: '/library', icon: Search },
]

const preparedNavigation = [
  { label: 'My Resources', icon: Bookmark },
  { label: 'Upload', icon: UploadCloud },
  { label: 'Download History', icon: History },
]

const pageCopy: Record<string, { title: string; description: string }> = {
  '/dashboard': { title: 'Overview', description: 'Welcome back, Alex.' },
  '/library': { title: 'Resource Library', description: 'Discover trusted learning materials.' },
}

function ApiStatus() {
  const health = useHealth()
  const connected = health.status === 'connected'

  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.04] p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-sidebar-foreground">
        <span className={cn('size-2 rounded-full', health.status === 'loading' ? 'animate-pulse bg-warning' : connected ? 'bg-success' : 'bg-sidebar-muted')} />
        {health.status === 'loading' ? 'Checking API' : connected ? 'API connected' : 'API offline'}
      </div>
      <p className="mt-1.5 text-[11px] leading-4 text-sidebar-muted">
        {connected ? 'Frontend and backend are communicating.' : 'Start FastAPI to enable live data.'}
      </p>
    </div>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar px-3 py-4 text-sidebar-foreground">
      <div className="flex h-11 items-center px-2"><BrandLogo inverse /></div>
      <nav className="mt-6 space-y-1" aria-label="Workspace navigation">
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-sidebar-muted">Workspace</p>
        {navigation.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) => cn(
              'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
              isActive ? 'bg-white/10 text-sidebar-active shadow-sm' : 'text-sidebar-foreground hover:bg-white/[0.06] hover:text-white',
            )}
          >
            <Icon className="size-[18px]" aria-hidden="true" /> {label}
          </NavLink>
        ))}

        <p className="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-sidebar-muted">Personal</p>
        {preparedNavigation.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            disabled
            title={`${label} will be available in a later phase`}
            className="flex h-10 w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-sidebar-muted"
          >
            <Icon className="size-[18px]" aria-hidden="true" /> {label}
            <span className="ml-auto text-[9px] font-bold uppercase tracking-wider">Soon</span>
          </button>
        ))}
      </nav>

      <div className="mt-auto space-y-3">
        <ApiStatus />
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">AJ</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">Alex Johnson</p>
            <p className="truncate text-[11px] text-sidebar-muted">Student</p>
          </div>
          <ChevronDown className="size-4 text-sidebar-muted" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const copy = pageCopy[location.pathname] ?? pageCopy['/dashboard']

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block"><SidebarContent /></aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/55" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <aside className="relative h-full w-[280px] shadow-2xl">
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-lg text-sidebar-foreground hover:bg-white/10" aria-label="Close menu">
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center border-b border-border bg-background/92 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="mr-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu aria-hidden="true" />
          </Button>
          <div>
            <h1 className="text-[15px] font-semibold text-foreground sm:text-base">{copy.title}</h1>
            <p className="hidden text-xs text-muted-foreground sm:block">{copy.description}</p>
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Link to="/library" className="mr-1 hidden h-10 w-56 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground shadow-sm transition hover:border-primary/40 xl:flex">
              <Search className="size-4" aria-hidden="true" /> Search resources
              <span className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 text-[10px]">⌘ K</span>
            </Link>
            <ThemeToggle />
            <Button variant="ghost" size="icon" aria-label="Notifications" title="Notifications will be added later">
              <Bell aria-hidden="true" />
            </Button>
            <span className="ml-1 grid size-9 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground sm:hidden">AJ</span>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  )
}
