import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { AuthContext, type AuthStatus } from '@/features/auth/auth-context'
import { getCurrentUser, registerAccount, requestAccessToken } from '@/features/auth/auth-service'
import {
  AUTH_EXPIRED_EVENT,
  clearStoredAccessToken,
  getStoredAccessToken,
  storeAccessToken,
} from '@/features/auth/auth-storage'
import type { AuthUser, RegisterInput } from '@/types/auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [user, setUser] = useState<AuthUser | null>(null)

  const logout = useCallback(() => {
    clearStoredAccessToken()
    setUser(null)
    setStatus('anonymous')
  }, [])

  useEffect(() => {
    let active = true
    const token = getStoredAccessToken()
    if (!token) {
      setStatus('anonymous')
      return
    }

    getCurrentUser()
      .then((currentUser) => {
        if (!active) return
        setUser(currentUser)
        setStatus('authenticated')
      })
      .catch(() => {
        if (active) logout()
      })

    return () => {
      active = false
    }
  }, [logout])

  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, logout)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, logout)
  }, [logout])

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    const token = await requestAccessToken(email, password)
    storeAccessToken(token.access_token, remember)
    try {
      const currentUser = await getCurrentUser()
      setUser(currentUser)
      setStatus('authenticated')
      return currentUser
    } catch (error) {
      clearStoredAccessToken()
      throw error
    }
  }, [])

  const register = useCallback((input: RegisterInput) => registerAccount(input), [])

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

