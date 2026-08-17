import { ArrowLeft, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'

export function AuthPageLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[0.9fr_1.1fr]">
      <section className="relative hidden overflow-hidden bg-sidebar p-10 text-white lg:flex lg:flex-col xl:p-14">
        <div className="pointer-events-none absolute -right-28 -top-28 size-96 rounded-full bg-primary/30 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-36 -left-20 size-96 rounded-full bg-primary/15 blur-3xl" aria-hidden="true" />
        <div className="relative"><BrandLogo inverse /></div>
        <div className="relative my-auto max-w-md py-12">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Your academic workspace</p>
          <h1 className="mt-5 text-balance text-4xl font-bold leading-tight tracking-[-0.04em] xl:text-5xl">The right resource, right when you need it.</h1>
          <p className="mt-5 max-w-sm text-sm leading-7 text-sidebar-foreground">EduVault brings verified university materials into one focused, searchable place.</p>
          <div className="mt-10 space-y-4">
            {[
              { icon: FileCheck2, text: 'Lecturer-uploaded, reviewed resources' },
              { icon: ShieldCheck, text: 'Secure role-aware access' },
              { icon: CheckCircle2, text: 'Organized by course and category' },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-3 text-sm text-sidebar-foreground">
                <span className="grid size-8 place-items-center rounded-lg bg-white/8 text-primary"><Icon className="size-4" aria-hidden="true" /></span>
                {text}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-sidebar-muted">EduVault · Digital Learning Resource Management System</p>
      </section>

      <section className="flex min-h-screen flex-col p-5 sm:p-8 lg:p-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden"><BrandLogo /></div>
          <Button asChild variant="ghost" className="ml-auto"><Link to="/"><ArrowLeft aria-hidden="true" /> Back to home</Link></Button>
          <ThemeToggle />
        </div>
        {children}
      </section>
    </main>
  )
}

