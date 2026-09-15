import {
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
  UsersRound,
  BookOpen,
  CalendarDays,
  Settings,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { NotificationBell } from '@/components/courses/notification-bell'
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
    { label: 'Class Management', to: '/admin/courses', icon: BookOpen },
    { label: 'Academic Terms', to: '/admin/terms', icon: CalendarDays },
    { label: 'Review Queue', to: '/admin/reviews', icon: ClipboardCheck },
    { label: 'Catalog Management', to: '/admin/catalog', icon: ShieldCheck },
    { label: 'User Management', to: '/admin/users', icon: UsersRound },
    { label: 'Lecturer Requests', to: '/admin/lecturer-requests', icon: ClipboardCheck },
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
        {connected ? 'Frontend and backend are communicating.' : 'Start the NestJS backend to enable live data.'}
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
        ...(user.role !== 'admin' ? [{ label: 'My Classes', to: '/classes', icon: BookOpen }] : []),
        { label: 'Library', to: '/library', icon: Search },
        { label: 'Assistant', to: '/assistant', icon: BookOpen },
        { label: 'Saved Resources', to: '/saved-resources', icon: Bookmark },
        { label: 'Activity History', to: '/download-history', icon: History },
        { label: 'Account Settings', to: '/settings', icon: Settings },
      ]
    : [{ label: 'Library', to: '/library', icon: Search }]

  return (
    <div className="flex h-full flex-col bg-sidebar px-3 py-4 text-sidebar-foreground">
      <div className="flex h-11 items-center px-2"><BrandLogo inverse /></div>
      <nav className="my-6 min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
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
  const mobilePanelRef = useRef<HTMLElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const firstName = user?.fullName.split(' ')[0]
  const pageCopy = location.pathname === '/library'
    ? { title: 'Resource Library', description: 'Discover approved learning materials.' }
    : location.pathname.startsWith('/classes') || location.pathname === '/admin/courses'
      ? { title: 'Classes', description: 'Resources, teaching and learning together.' }
    : location.pathname === '/notifications'
      ? { title: 'Notifications', description: 'Updates from your learning workspace.' }
    : location.pathname === '/admin/terms'
      ? { title: 'Academic Terms', description: 'Manage the institutional teaching calendar.' }
    : location.pathname === '/download-history'
      ? { title: 'Activity History', description: 'Review your personal views and file transfers.' }
    : location.pathname === '/saved-resources'
      ? { title: 'Saved Resources', description: 'Return to your approved learning collection.' }
    : location.pathname === '/access-denied'
      ? { title: 'Access Denied', description: 'This area is restricted to another role.' }
    : location.pathname === '/admin/users'
      ? { title: 'User Management', description: 'Manage normal account access and roles.' }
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

  useEffect(() => {
    if (!mobileOpen) return
    const panel = mobilePanelRef.current
    const focusable = panel
      ? Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
      : []
    focusable[0]?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobileOpen(false)
        return
      }
      if (event.key !== 'Tab' || focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.getElementById('mobile-menu-button')?.focus()
    }
  }, [mobileOpen])

  return (
    <div className="min-h-screen bg-background">
      <a href="#main-content" className="fixed left-3 top-3 z-[80] -translate-y-20 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg transition focus:translate-y-0">Skip to main content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block"><SidebarContent user={user} onLogout={handleLogout} /></aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/55" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside ref={mobilePanelRef} role="dialog" aria-modal="true" aria-label="Mobile navigation" className="relative h-full w-[min(280px,calc(100vw-40px))] shadow-2xl">
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-lg text-sidebar-foreground hover:bg-white/10" aria-label="Close menu">
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent user={user} onNavigate={() => setMobileOpen(false)} onLogout={handleLogout} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center border-b border-border bg-background/92 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button id="mobile-menu-button" variant="ghost" size="icon" className="mr-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu aria-hidden="true" />
          </Button>
          <div>
            <h1 className="text-[15px] font-semibold text-foreground sm:text-base">{pageCopy.title}</h1>
            <p className="hidden text-xs text-muted-foreground sm:block">{pageCopy.description}</p>
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Link to="/library" className="mr-1 hidden h-10 w-56 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground shadow-sm transition hover:border-primary/40 xl:flex">
              <Search className="size-4" aria-hidden="true" /> Search resources
            </Link>
            <ThemeToggle />
            {user && <NotificationBell key={user.id} />}
            {user ? (
              <span className="ml-1 grid size-9 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground lg:hidden">{initials(user.fullName)}</span>
            ) : (
              <Button asChild size="sm" className="ml-1"><Link to="/login">Sign in</Link></Button>
            )}
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  )
}
