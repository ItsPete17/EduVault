import { ArrowLeft, SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'

export function NotFoundPage() {
  const { user } = useAuth()
  const destination = user ? '/dashboard' : '/'
  return (
    <main className="flex min-h-screen flex-col bg-background p-6">
      <BrandLogo />
      <div className="m-auto flex max-w-md flex-col items-center py-16 text-center">
        <span className="grid size-14 place-items-center rounded-xl bg-muted text-muted-foreground"><SearchX className="size-6" aria-hidden="true" /></span>
        <p className="mt-6 text-sm font-bold uppercase tracking-[0.15em] text-primary">404</p>
        <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em] text-foreground">Page not found</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">The page is unavailable or you may not have permission to view it. Private resource existence is never disclosed here.</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button asChild><Link to={destination}><ArrowLeft aria-hidden="true" /> {user ? 'Return to dashboard' : 'Return home'}</Link></Button>
          <Button asChild variant="secondary"><Link to="/library">Browse library</Link></Button>
        </div>
      </div>
    </main>
  )
}
