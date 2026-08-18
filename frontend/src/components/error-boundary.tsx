import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'

import { BrandLogo } from '@/components/brand-logo'
import { Button } from '@/components/ui/button'

type ErrorBoundaryState = { hasError: boolean }

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('EduVault rendering failure', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="flex min-h-screen flex-col bg-background p-5 sm:p-8">
        <BrandLogo />
        <section className="m-auto w-full max-w-lg rounded-2xl border border-border bg-card p-6 text-center shadow-soft sm:p-8" role="alert">
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-danger-soft text-danger">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-2xl font-bold tracking-[-0.03em] text-card-foreground">Something went wrong</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">EduVault could not display this page. Your account and saved data have not been changed.</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button type="button" onClick={() => this.setState({ hasError: false })}><RotateCcw aria-hidden="true" /> Try again</Button>
            <Button asChild variant="secondary"><a href="/dashboard">Return to dashboard</a></Button>
          </div>
        </section>
      </main>
    )
  }
}
