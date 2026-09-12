import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UserRound, ShieldCheck, Link2, GraduationCap } from 'lucide-react'
import { AccountField, AccountNotice, AccountPanel } from '@/components/account/account-ui'
import { GoogleButton } from '@/components/account/google-button'
import { LecturerRequests } from '@/components/account/lecturer-requests'
import { SessionList } from '@/components/account/session-list'
import { Button } from '@/components/ui/button'
import { accountApi, accountError, type AccountProfile } from '@/features/account/account-service'
import { AUTH_UPDATED_EVENT } from '@/features/auth/auth-storage'

export function AccountSettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'profile'
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [name, setName] = useState('')
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [unlink, setUnlink] = useState(false)
  const load = useCallback(async () => {
    try { const result = await accountApi<AccountProfile>('GET', '/account'); setProfile(result); setName(result.full_name) }
    catch (err) { setError(accountError(err)) }
  }, [])
  useEffect(() => { void load() }, [load])
  const act = async (method: string, path: string, data: unknown, message: string) => {
    setBusy(true); setError(''); setNotice('')
    try {
      await accountApi(method, path, data); setNotice(message); setCurrent(''); setPassword(''); setConfirmation(''); setUnlink(false)
      await load(); window.dispatchEvent(new Event(AUTH_UPDATED_EVENT))
    } catch (err) { setError(accountError(err)) } finally { setBusy(false) }
  }
  const changePassword = (event: FormEvent) => {
    event.preventDefault()
    if (password !== confirmation) { setError('Passwords do not match.'); return }
    void act('POST', '/account/password', { current_password: current, new_password: password }, 'Password changed. Other sessions have been signed out; this session remains active.')
  }
  const tabs = [{ id: 'profile', label: 'Profile', icon: UserRound }, { id: 'security', label: 'Security', icon: ShieldCheck }, { id: 'accounts', label: 'Connected accounts', icon: Link2 }, { id: 'lecturer', label: 'Lecturer access', icon: GraduationCap }]
  return <main className="mx-auto max-w-4xl space-y-6"><header><p className="text-xs font-bold uppercase tracking-widest text-primary">Your account</p><h1 className="mt-2 text-3xl font-bold tracking-tight">Account Settings</h1><p className="mt-2 text-sm text-muted-foreground">Manage your identity, sign-in methods, and active devices.</p></header>
    <nav aria-label="Account settings sections" className="flex flex-wrap gap-2">{tabs.map(({ id, label, icon: Icon }) => <Button key={id} variant={tab === id ? 'default' : 'secondary'} aria-current={tab === id ? 'page' : undefined} onClick={() => { setParams({ tab: id }); setCurrent(''); setPassword(''); setConfirmation(''); setError(''); setNotice('') }}><Icon aria-hidden="true" />{label}</Button>)}</nav>
    <AccountNotice message={error} error /><AccountNotice message={notice} />
    {!profile ? <div role="status">Loading your account… <Button variant="ghost" onClick={() => void load()}>Retry</Button></div> : <>
    {(!tabs.some((item) => item.id === tab) || tab === 'profile') && <AccountPanel title="Profile"><dl className="grid gap-4 text-sm sm:grid-cols-2">{[['Email', profile.email], ['Role', profile.role], ['Verification', profile.email_verified_at ? 'Verified' : 'Unverified'], ['Account status', profile.is_active ? 'Active' : 'Inactive'], ['Joined', new Date(profile.created_at).toLocaleDateString()]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}</dl><form className="space-y-4 border-t border-border pt-5" onSubmit={(e) => { e.preventDefault(); void act('PATCH', '/account', { full_name: name }, 'Profile updated.') }}><AccountField label="Full name" autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={busy}>Save profile</Button></form><p className="text-xs text-muted-foreground">Email changes are not available in this phase. Roles are administrator-managed.</p></AccountPanel>}
    {tab === 'security' && <><AccountPanel title={profile.has_password ? 'Change password' : 'Set up password sign-in'}>{profile.has_password ? <form onSubmit={changePassword} className="space-y-4"><AccountField label="Current password" type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={(e) => setCurrent(e.target.value)} /><AccountField label="New password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} /><AccountField label="Confirm new password" type="password" autoComplete="new-password" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /><p className="text-sm text-muted-foreground">Use an 8–128 character passphrase. Changing it signs out your other sessions.</p><Button type="submit" disabled={busy}>Change password</Button></form> : <p className="text-sm leading-6">Use <Link className="text-primary underline" to="/forgot-password" state={{ email: profile.email }}>password recovery</Link> to verify ownership of your EduVault email and establish a password. Completing it signs out all sessions.</p>}</AccountPanel><SessionList /></>}
    {tab === 'accounts' && <AccountPanel title="Connected accounts"><p className="text-sm">Password sign-in: {profile.has_password ? 'Available' : 'Not set up'}<br />Google: {profile.google_connected ? 'Connected' : 'Not connected'}</p><p className="text-sm text-muted-foreground">Google cannot change your EduVault role or email. Connecting requires proof of both accounts.</p>{profile.has_password && <AccountField label="Current password for account changes" type="password" autoComplete="current-password" maxLength={128} value={current} onChange={(e) => setCurrent(e.target.value)} />}
      {!profile.google_connected ? <GoogleButton purpose="link" password={current} /> : !profile.has_password ? <p className="text-sm text-muted-foreground">Set up a password in Security before disconnecting Google so you retain a sign-in method.</p> : <><Button variant="outline" disabled={busy || !current} onClick={() => setUnlink(true)}>Disconnect Google</Button>{unlink && <div className="space-y-3 rounded-xl bg-muted p-4"><p>Disconnect Google and sign out other sessions? You can still use your password.</p><Button disabled={busy} onClick={() => void act('POST', '/account/google/disconnect', { current_password: current }, 'Google disconnected. Other sessions were signed out.')}>Confirm disconnect</Button><Button variant="ghost" onClick={() => setUnlink(false)}>Cancel</Button></div>}</>}
    </AccountPanel>}
    {tab === 'lecturer' && <LecturerRequests canApply={profile.role === 'student'} />}
    </>}
  </main>
}
