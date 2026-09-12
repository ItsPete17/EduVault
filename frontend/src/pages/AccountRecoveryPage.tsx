import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AuthPageLayout } from '@/components/auth-page-layout'
import { AccountField, AccountNotice } from '@/components/account/account-ui'
import { Button } from '@/components/ui/button'
import { accountApi, accountError } from '@/features/account/account-service'
import { broadcastLogout } from '@/features/auth/auth-storage'

type Mode = 'forgot' | 'reset' | 'verify' | 'resend'
const titles: Record<Mode, string> = { forgot: 'Forgot password', reset: 'Reset password', verify: 'Verify your email', resend: 'Resend verification' }
export function AccountRecoveryPage({ mode }: { mode: Mode }) {
  const location = useLocation()
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '')
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }, [])
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setMessage('')
    if (mode === 'reset' && password !== confirmation) { setError('Passwords do not match.'); return }
    setBusy(true)
    try {
      const routes = { forgot: '/auth/forgot-password', reset: '/auth/reset-password', verify: '/auth/verify-email', resend: '/auth/verification/resend' }
      const data = mode === 'verify' ? { token } : mode === 'reset' ? { token, new_password: password } : { email }
      const result = await accountApi<{ message: string }>('POST', routes[mode], data)
      setMessage(result.message); setDone(true); setPassword(''); setConfirmation('')
      if (mode === 'reset') broadcastLogout()
    } catch (err) { setError(accountError(err)) } finally { setBusy(false) }
  }
  const missing = (mode === 'verify' || mode === 'reset') && !token
  return <AuthPageLayout><main className="mx-auto w-full max-w-md space-y-6 py-16">
    <h1 className="text-3xl font-bold tracking-tight">{titles[mode]}</h1>
    <p className="text-sm leading-6 text-muted-foreground">{mode === 'verify' ? 'Confirm your email ownership to activate sign-in. This does not change your role.' : mode === 'reset' ? 'Choose a new 8–128 character passphrase. All existing sessions will be signed out.' : 'We will send the next step if an eligible account exists. Check your email; delivery may take a moment.'}</p>
    <AccountNotice message={message} /><AccountNotice message={error || (missing ? 'This link is missing its token. Request a new email below.' : '')} error />
    {!done && !missing && <form onSubmit={submit} className="space-y-5">
      {(mode === 'forgot' || mode === 'resend') && <AccountField label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
      {mode === 'reset' && <><AccountField label="New password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} /><AccountField label="Confirm new password" type="password" autoComplete="new-password" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></>}
      <Button type="submit" disabled={busy} className="w-full">{busy ? 'Please wait…' : mode === 'verify' ? 'Verify email' : mode === 'reset' ? 'Reset password' : 'Send email'}</Button>
    </form>}
    <div className="flex flex-wrap gap-4 text-sm text-primary"><Link to="/login">Back to sign in</Link>{(mode === 'verify' || mode === 'resend') ? <Link to="/resend-verification">Request verification email</Link> : <Link to="/forgot-password">Request reset email</Link>}</div>
  </main></AuthPageLayout>
}
