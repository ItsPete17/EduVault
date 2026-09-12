import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { AccountNotice } from './account-ui'
import { accountApi, accountError, type AccountProfile } from '@/features/account/account-service'

export function AdminSecuritySummary({ userId, readOnly }: { userId: number; readOnly: boolean }) {
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    let active = true
    accountApi<AccountProfile>('GET', '/admin/users/' + userId + '/security')
      .then((data) => { if (active) setProfile(data) }).catch((err) => { if (active) setError(accountError(err)) })
    return () => { active = false }
  }, [userId])
  const run = async (action: string) => {
    setBusy(true); setError(''); setNotice('')
    try {
      await accountApi('POST', '/admin/users/' + userId + '/' + action)
      setNotice(action === 'revoke-sessions' ? 'All sessions for this account were revoked.' : 'A recovery email will be sent if this account is eligible.')
      if (action === 'revoke-sessions') setProfile((value) => value ? { ...value, active_session_count: 0 } : value)
      setConfirm(false)
    } catch (err) { setError(accountError(err)) } finally { setBusy(false) }
  }
  return <section aria-label="Account security summary" className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">Account security</h3><AccountNotice message={error} error /><AccountNotice message={notice} />{profile ? <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Email verification</dt><dd>{profile.email_verified_at ? 'Verified' : 'Unverified'}</dd></div><div><dt className="text-muted-foreground">Sign-in methods</dt><dd>{[profile.has_password && 'Password', profile.google_connected && 'Google'].filter(Boolean).join(', ') || 'None'}</dd></div><div><dt className="text-muted-foreground">Active sessions</dt><dd>{profile.active_session_count}</dd></div><div><dt className="text-muted-foreground">Last sign-in</dt><dd>{profile.last_login_at ? new Date(profile.last_login_at).toLocaleString() : 'Not yet'}</dd></div></dl> : !error && <p role="status">Loading security summary…</p>}
    {!readOnly && <div className="space-y-3"><p className="text-xs text-muted-foreground">Recovery sends an email to the account owner. Passwords and recovery tokens are never shown here.</p><div className="flex flex-wrap gap-2"><Button disabled={busy} variant="outline" onClick={() => void run('send-password-reset')}>Send password reset</Button><Button disabled={busy} variant="outline" onClick={() => setConfirm(true)}>Revoke all sessions</Button></div>{confirm && <div className="space-y-2 rounded-lg bg-muted p-3"><p className="text-sm">Sign this user out on all devices?</p><Button disabled={busy} onClick={() => void run('revoke-sessions')}>Confirm revocation</Button><Button disabled={busy} variant="ghost" onClick={() => setConfirm(false)}>Keep sessions</Button></div>}</div>}
  </section>
}
