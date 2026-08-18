import {
  Bell,
  Bookmark,
  ClipboardCheck,
  Files,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  SquarePlus,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'
import type { AuthUser, UserRole } from '@/types/auth'

const roleNavigation = {
  student: [],
  lecturer: [
    { label: 'My Resources', to: '/my-resources', icon: Files },
    { label: 'Create Resource', to: '/resources/new', icon: SquarePlus },
  ],
  admin: [
    { label: 'Review Queue', to: '/admin/reviews', icon: ClipboardCheck },
    { label: 'Catalog Management', to: '/admin/catalog', icon: ShieldCheck },
  ],
} satisfies Record<UserRole, { label: string; to: string; icon: typeof Files }[]>

const roleLabels: Record<UserRole, string> = {
  student: 'Student',
  lecturer: 'Lecturer',
  admin: 'Administrator',
}
function initials(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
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

function UserPanel({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg px-2 py-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{initials(user.fullName)}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
        <p className="truncate text-[11px] text-sidebar-muted">{roleLabels[user.role]}</p>
      </div>
      <button type="button" onClick={onLogout} className="grid size-8 place-items-center rounded-lg text-sidebar-muted transition hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out">
        <LogOut className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function SidebarContent({ user, onNavigate, onLogout }: { user: AuthUser | null; onNavigate?: () => void; onLogout: () => void }) {
  const primaryNavigation = user
    ? [
        { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
        { label: 'Library', to: '/library', icon: Search },
        { label: 'Saved Resources', to: '/saved-resources', icon: Bookmark },
        { label: 'Activity History', to: '/download-history', icon: History },
      ]
    : [{ label: 'Library', to: '/library', icon: Search }]

  return (
    <div className="flex h-full flex-col bg-sidebar px-3 py-4 text-sidebar-foreground">
      <div className="flex h-11 items-center px-2"><BrandLogo inverse /></div>
      <nav className="mt-6 space-y-1" aria-label="Workspace navigation">
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-sidebar-muted">Workspace</p>
        {primaryNavigation.map(({ label, to, icon: Icon }) => (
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

        {user && roleNavigation[user.role].length > 0 && (
          <>
            <p className="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-sidebar-muted">{roleLabels[user.role]} tools</p>
            {roleNavigation[user.role].map(({ label, to, icon: Icon }) => (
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
          </>
        )}
      </nav>

      <div className="mt-auto space-y-3">
        <ApiStatus />
        {user ? (
          <UserPanel user={user} onLogout={onLogout} />
        ) : (
          <div className="rounded-lg border border-white/8 p-3">
            <p className="text-xs font-semibold text-white">Your workspace</p>
            <p className="mt-1 text-[11px] leading-4 text-sidebar-muted">Sign in to open your dashboard and personal tools.</p>
            <Button asChild size="sm" className="mt-3 w-full" onClick={onNavigate}><Link to="/login"><LogIn aria-hidden="true" /> Sign in</Link></Button>
          </div>
        )}
      </div>
    </div>
  )
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const firstName = user?.fullName.split(' ')[0]
  const pageCopy = location.pathname === '/library'
    ? { title: 'Resource Library', description: 'Discover approved learning materials.' }
    : location.pathname === '/download-history'
      ? { title: 'Activity History', description: 'Review your personal views and file transfers.' }
    : location.pathname === '/saved-resources'
      ? { title: 'Saved Resources', description: 'Return to your approved learning collection.' }
    : location.pathname === '/my-resources'
      ? { title: 'My Resources', description: 'Manage your learning-resource metadata.' }
      : location.pathname === '/resources/new'
        ? { title: 'Create Resource', description: 'Submit a metadata record for review.' }
        : location.pathname.endsWith('/edit')
          ? { title: 'Edit Resource', description: 'Update authorized resource metadata.' }
          : location.pathname === '/admin/catalog'
            ? { title: 'Catalog Management', description: 'Manage categories and subjects.' }
            : location.pathname === '/admin/reviews'
              ? { title: 'Review Queue', description: 'Evaluate pending learning resources.' }
              : location.pathname.startsWith('/admin/reviews/')
                ? { title: 'Resource Review', description: 'Inspect materials and record a decision.' }
            : location.pathname.startsWith('/resources/')
              ? { title: 'Resource Details', description: 'Review learning-resource metadata.' }
              : { title: 'Overview', description: firstName ? `Welcome back, ${firstName}.` : 'Your learning workspace.' }

  const handleLogout = () => {
    logout()
    setMobileOpen(false)
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block"><SidebarContent user={user} onLogout={handleLogout} /></aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/55" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <aside className="relative h-full w-[280px] shadow-2xl">
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-lg text-sidebar-foreground hover:bg-white/10" aria-label="Close menu">
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent user={user} onNavigate={() => setMobileOpen(false)} onLogout={handleLogout} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center border-b border-border bg-background/92 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="mr-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu aria-hidden="true" />
          </Button>
          <div>
            <h1 className="text-[15px] font-semibold text-foreground sm:text-base">{pageCopy.title}</h1>
            <p className="hidden text-xs text-muted-foreground sm:block">{pageCopy.description}</p>
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Link to="/library" className="mr-1 hidden h-10 w-56 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground shadow-sm transition hover:border-primary/40 xl:flex">
              <Search className="size-4" aria-hidden="true" /> Search resources
              <span className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 text-[10px]">⌘ K</span>
            </Link>
            <ThemeToggle />
            {user && (
              <Button variant="ghost" size="icon" aria-label="Notifications" title="Notifications will be added later">
                <Bell aria-hidden="true" />
              </Button>
            )}
            {user ? (
              <span className="ml-1 grid size-9 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground lg:hidden">{initials(user.fullName)}</span>
            ) : (
              <Button asChild size="sm" className="ml-1"><Link to="/login">Sign in</Link></Button>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  )
}
