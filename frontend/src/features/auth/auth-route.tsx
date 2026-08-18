import { LoaderCircle } from 'lucide-react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { useAuth } from '@/features/auth/auth-context'
import type { UserRole } from '@/types/auth'

function AuthenticationLoader() {
  return (
    <main className="flex min-h-screen flex-col bg-background p-6">
      <BrandLogo />
      <div className="m-auto flex flex-col items-center gap-3 text-center">
        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
          <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
        </span>
        <p className="text-sm font-semibold text-foreground">Checking your session</p>
        <p className="text-xs text-muted-foreground">This should only take a moment.</p>
      </div>
    </main>
  )
}

export function ProtectedRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'checking') return <AuthenticationLoader />
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  }
  return <Outlet />
}

export function GuestRoute() {
  const { status } = useAuth()

  if (status === 'checking') return <AuthenticationLoader />
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />
  return <Outlet />
}

export function RoleRoute({ allowedRoles }: { allowedRoles: UserRole[] }) {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'checking') return <AuthenticationLoader />
  if (status === 'anonymous' || !user) return <Navigate to="/login" replace />
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/access-denied" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}
