import { CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { AuthPageLayout } from '@/components/auth-page-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/auth-context'
import { AuthenticationError } from '@/features/auth/auth-service'

type LoginLocationState = {
  from?: string
  registered?: boolean
  email?: string
}

function safeDestination(path: string | undefined): string {
  return path?.startsWith('/') && !path.startsWith('//') ? path : '/dashboard'
}

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LoginLocationState | null
  const [email, setEmail] = useState(state?.email ?? '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(email, password, remember)
      navigate(safeDestination(state?.from), { replace: true })
    } catch (caughtError) {
      setError(
        caughtError instanceof AuthenticationError
          ? caughtError.message
          : 'Unable to sign in right now. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPageLayout>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col justify-center py-12">
        <div className="mb-8">
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><LockKeyhole className="size-5" aria-hidden="true" /></span>
          <h1 className="mt-6 text-3xl font-bold tracking-[-0.035em] text-foreground">Welcome back</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Sign in to continue to your EduVault workspace.</p>
        </div>

        {state?.registered && (
          <div className="mb-5 flex gap-3 rounded-lg border border-success/20 bg-success-soft px-3.5 py-3 text-sm text-success" role="status">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>Your student account is ready. Sign in to continue.</p>
          </div>
        )}

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-semibold text-foreground">Email address</label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="name@university.edu"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(error)}
              required
            />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="password" className="text-sm font-semibold text-foreground">Password</label>
              <span className="text-xs font-medium text-muted-foreground" title="Password recovery is planned for a later phase">Forgot password?</span>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="pr-11"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(error)}
                required
              />
              <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="size-4 rounded border-input accent-primary" /> Remember me on this device
          </label>

          {error && <p className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-3 text-sm text-danger" role="alert">{error}</p>}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-7 text-center text-sm text-muted-foreground">
          New to EduVault? <Link to="/register" className="font-semibold text-primary hover:underline">Create an account</Link>
        </p>
      </div>
    </AuthPageLayout>
  )
}

