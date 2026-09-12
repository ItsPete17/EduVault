import { useCallback, useEffect, useState } from 'react'
import { Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AccountNotice, AccountPanel } from './account-ui'
import { accountApi, accountError, type AccountSession } from '@/features/account/account-service'
import { broadcastLogout } from '@/features/auth/auth-storage'

export function SessionList() {
  const [sessions, setSessions] = useState<AccountSession[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<{ path: string; method: string; leave: boolean; label: string } | null>(null)
  const load = useCallback(async () => {
    try { setSessions(await accountApi<AccountSession[]>('GET', '/account/sessions')) }
    catch (err) { setError(accountError(err)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])
  const revoke = async () => {
    if (!confirm) return
    setBusy(true); setError('')
    try {
      await accountApi(confirm.method, confirm.path)
      if (confirm.leave) broadcastLogout()
      else await load()
      setConfirm(null)
    } catch (err) { setError(accountError(err)) } finally { setBusy(false) }
  }
  return <AccountPanel title="Active sessions">
    <p className="text-sm text-muted-foreground">Device labels are approximate. Sessions expire automatically; signing out revokes their access immediately.</p>
    <AccountNotice message={error} error />
    {loading ? <p role="status">Loading sessions…</p> : sessions.length ? <ul className="divide-y divide-border">{sessions.map((session) => <li key={session.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"><Monitor className="size-5 text-muted-foreground" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="font-medium">{session.device_label}{session.current && ' · This session'}</p><p className="text-xs leading-5 text-muted-foreground">{session.auth_method} · Last used {new Date(session.last_seen_at).toLocaleString()}<br />Expires {new Date(session.expires_at).toLocaleString()}</p></div><Button variant="outline" disabled={busy} onClick={() => setConfirm({ path: '/account/sessions/' + session.id, method: 'DELETE', leave: session.current, label: session.current ? 'Sign out this session?' : 'Revoke this session?' })}>{session.current ? 'Sign out' : 'Revoke session'}</Button></li>)}</ul> : <p>No active sessions.</p>}
    <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={busy} onClick={() => setConfirm({ path: '/account/sessions/revoke-others', method: 'POST', leave: false, label: 'Sign out every other session?' })}>Sign out other devices</Button><Button variant="outline" disabled={busy} onClick={() => setConfirm({ path: '/account/sessions/revoke-all', method: 'POST', leave: true, label: 'Sign out all devices, including this one?' })}>Sign out all devices</Button></div>
    {confirm && <div role="group" aria-label="Confirm session revocation" className="space-y-3 rounded-xl border border-border bg-muted p-4"><p>{confirm.label}</p><p className="text-sm text-muted-foreground">A fresh sign-in will be required on affected devices.</p><div className="flex gap-3"><Button disabled={busy} onClick={() => void revoke()}>Confirm sign out</Button><Button disabled={busy} variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button></div></div>}
  </AccountPanel>
}
