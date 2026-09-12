import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AuthContext, type AuthStatus } from '@/features/auth/auth-context'
import { getCurrentUser, registerAccount, requestAccessToken } from '@/features/auth/auth-service'
import {
  AUTH_EXPIRED_EVENT, AUTH_UPDATED_EVENT, AUTH_LOGOUT_KEY,
  clearStoredAccessToken, getStoredAccessToken, storeAccessToken, broadcastLogout,
} from '@/features/auth/auth-storage'
import { logoutSession, refreshSession } from '@/services/api'
import type { AuthUser, RegisterInput } from '@/types/auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [user, setUser] = useState<AuthUser | null>(null)
  const authEpoch = useRef(0)
  const clear = useCallback(() => {
    authEpoch.current += 1
    clearStoredAccessToken()
    setUser(null)
    setStatus('anonymous')
  }, [])
  const logout = useCallback(() => {
    authEpoch.current += 1
    setStatus('checking')
    setUser(null)
    void logoutSession().catch(() => {
      sessionStorage.setItem('eduvault-session-notice', 'Sign-out could not reach the server. Retry when connected, or revoke this device from Settings.')
    }).finally(() => { broadcastLogout(); clear() })
  }, [clear])
  useEffect(() => {
    let active = true
    const load = async () => {
      const epoch = authEpoch.current
      try {
        if (!getStoredAccessToken()) await refreshSession()
        const current = await getCurrentUser()
        if (active && epoch === authEpoch.current) { setUser(current); setStatus('authenticated') }
      } catch { if (active && epoch === authEpoch.current) clear() }
    }
    void load()
    const onStorage = (event: StorageEvent) => { if (event.key === AUTH_LOGOUT_KEY) clear() }
    const onFocus = () => { if (getStoredAccessToken()) void load() }
    window.addEventListener(AUTH_EXPIRED_EVENT, clear)
    window.addEventListener(AUTH_UPDATED_EVENT, onFocus)
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onFocus)
    return () => {
      active = false
      window.removeEventListener(AUTH_EXPIRED_EVENT, clear)
      window.removeEventListener(AUTH_UPDATED_EVENT, onFocus)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onFocus)
    }
  }, [clear])
  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    authEpoch.current += 1
    const token = await requestAccessToken(email, password, remember)
    storeAccessToken(token.access_token)
    try {
      const current = await getCurrentUser()
      setUser(current); setStatus('authenticated')
      return current
    } catch (error) { clearStoredAccessToken(); throw error }
  }, [])
  const register = useCallback((input: RegisterInput) => registerAccount(input), [])
  const value = useMemo(() => ({ status, user, login, register, logout }), [status, user, login, register, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
