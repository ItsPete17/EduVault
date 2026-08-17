import { ArrowLeft, CheckCircle2, Eye, EyeOff, FileCheck2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { BrandLogo } from '@/components/brand-logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function LoginPage() {
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
  }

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
              { icon: ShieldCheck, text: 'Role-aware, security-conscious foundation' },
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

        <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col justify-center py-12">
          <div className="mb-8">
            <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><LockKeyhole className="size-5" aria-hidden="true" /></span>
            <h1 className="mt-6 text-3xl font-bold tracking-[-0.035em] text-foreground">Welcome back</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Sign in to continue to your EduVault workspace.</p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-foreground">Email address</label>
              <Input id="email" type="email" autoComplete="email" placeholder="name@university.edu" required />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-semibold text-foreground">Password</label>
                <span className="text-xs font-medium text-muted-foreground" title="Password recovery will be added with authentication">Forgot password?</span>
              </div>
              <div className="relative">
                <Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" className="pr-11" required />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
              <input type="checkbox" className="size-4 rounded border-input accent-primary" /> Remember me on this device
            </label>
            <Button type="submit" size="lg" className="w-full">Sign in</Button>
            <p className="rounded-lg border border-border bg-muted/60 px-3 py-2.5 text-center text-xs leading-5 text-muted-foreground">Authentication is intentionally prepared for Phase 2. This form does not submit credentials yet.</p>
          </form>

          <p id="registration" className="mt-7 text-center text-sm text-muted-foreground">
            New to EduVault? <span className="font-semibold text-primary" title="Registration will be available in Phase 2">Create an account</span>
          </p>
        </div>
      </section>
    </main>
  )
}

