import { Eye, EyeOff, LoaderCircle, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AuthPageLayout } from '@/components/auth-page-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/auth-context'
import { AuthenticationError } from '@/features/auth/auth-service'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!emailPattern.test(email.trim())) {
      setError('Please enter a valid email address.')
      return
    }
    if (password.length < 8 || password.length > 128) {
      setError('Password must contain between 8 and 128 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const user = await register({ fullName, email, password })
      navigate('/login', { replace: true, state: { registered: true, email: user.email } })
    } catch (caughtError) {
      setError(
        caughtError instanceof AuthenticationError
          ? caughtError.message
          : 'Unable to create your account right now. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPageLayout>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col justify-center py-10">
        <div className="mb-7">
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary"><UserPlus className="size-5" aria-hidden="true" /></span>
          <h1 className="mt-6 text-3xl font-bold tracking-[-0.035em] text-foreground">Create your account</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Join as a student and start organizing your university resources.</p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate aria-describedby={error ? 'register-error' : undefined}>
          <div>
            <label htmlFor="full-name" className="mb-2 block text-sm font-semibold text-foreground">Full name</label>
            <Input id="full-name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Taylor Morgan" maxLength={120} required />
          </div>
          <div>
            <label htmlFor="register-email" className="mb-2 block text-sm font-semibold text-foreground">Email address</label>
            <Input id="register-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@university.edu" required />
          </div>
          <div>
            <label htmlFor="register-password" className="mb-2 block text-sm font-semibold text-foreground">Password</label>
            <div className="relative">
              <Input id="register-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" className="pr-11" minLength={8} maxLength={128} required />
              <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">Use 8–128 characters. Your password is never stored as plaintext.</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-foreground">Confirm password</label>
            <Input id="confirm-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Repeat your password" required />
          </div>

          {error && <p id="register-error" className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-3 text-sm text-danger" role="alert">{error}</p>}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {submitting ? 'Creating account…' : 'Create student account'}
          </Button>
          <p className="text-center text-xs leading-5 text-muted-foreground">Public registration creates student accounts only. Lecturer and administrator roles are assigned through authorized university processes.</p>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account? <Link to="/login" className="font-semibold text-primary hover:underline">Sign in</Link>
        </p>
      </div>
    </AuthPageLayout>
  )
}
