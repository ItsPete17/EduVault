import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'

export function AccessDeniedPage() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center text-center" aria-labelledby="access-denied-heading">
      <span className="grid size-14 place-items-center rounded-xl bg-warning-soft text-warning"><ShieldAlert className="size-6" aria-hidden="true" /></span>
      <p className="mt-6 text-sm font-bold uppercase tracking-[0.15em] text-warning">Access denied</p>
      <h2 id="access-denied-heading" className="mt-2 text-3xl font-bold tracking-[-0.035em] text-foreground">This area is not available to your role</h2>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Your account is signed in, but this workspace tool requires different permissions. Backend authorization remains authoritative.</p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button asChild><Link to="/dashboard"><ArrowLeft aria-hidden="true" /> Return to dashboard</Link></Button>
        <Button asChild variant="secondary"><Link to="/library">Browse library</Link></Button>
      </div>
    </section>
  )
}
