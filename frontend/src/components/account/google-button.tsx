import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { AccountNotice } from './account-ui'
import { accountApi, accountError, startGoogle } from '@/features/account/account-service'

export function GoogleButton({ remember = false, purpose = 'login', password }: { remember?: boolean; purpose?: 'login' | 'link'; password?: string }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    accountApi<{ enabled: boolean }>('GET', '/auth/google/config').then((result) => { if (active) setEnabled(result.enabled) }).catch(() => undefined)
    return () => { active = false }
  }, [])
  if (!enabled) return <p className="text-xs text-muted-foreground">Google sign-in is not configured on this installation.</p>
  return <div className="space-y-3"><Button type="button" variant="outline" disabled={busy} className="w-full" onClick={() => {
    setBusy(true); setError('')
    void startGoogle(purpose, remember, password).catch((err) => { setError(accountError(err)); setBusy(false) })
  }}>{busy ? 'Opening Google…' : purpose === 'link' ? 'Connect Google' : 'Continue with Google'}</Button><AccountNotice message={error} error /></div>
}
