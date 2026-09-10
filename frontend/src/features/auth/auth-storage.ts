const PERSISTENT_TOKEN_KEY = 'eduvault-access-token'
const SESSION_TOKEN_KEY = 'eduvault-session-token'

export const AUTH_EXPIRED_EVENT = 'eduvault:auth-expired'
export const SESSION_NOTICE_KEY = 'eduvault-session-notice'

export function getStoredAccessToken(): string | null {
  return sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(PERSISTENT_TOKEN_KEY)
}

export function storeAccessToken(token: string, remember: boolean): void {
  clearStoredAccessToken()
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(remember ? PERSISTENT_TOKEN_KEY : SESSION_TOKEN_KEY, token)
}

export function clearStoredAccessToken(): void {
  localStorage.removeItem(PERSISTENT_TOKEN_KEY)
  sessionStorage.removeItem(SESSION_TOKEN_KEY)
}
