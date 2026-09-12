// Access credentials live only in memory. Remember Me is a server cookie policy.
const PERSISTENT_TOKEN_KEY = 'eduvault-access-token'
const SESSION_TOKEN_KEY = 'eduvault-session-token'
let accessToken: string | null = null
export const AUTH_EXPIRED_EVENT = 'eduvault:auth-expired'
export const AUTH_UPDATED_EVENT = 'eduvault:auth-updated'
export const AUTH_LOGOUT_KEY = 'eduvault-logout'
export const SESSION_NOTICE_KEY = 'eduvault-session-notice'
export function getStoredAccessToken(): string | null { return accessToken }
export function storeAccessToken(token: string, _remember = false): void {
  clearStoredAccessToken()
  accessToken = token
}
export function clearStoredAccessToken(): void {
  accessToken = null
  localStorage.removeItem(PERSISTENT_TOKEN_KEY)
  sessionStorage.removeItem(SESSION_TOKEN_KEY)
}
export function broadcastLogout(): void {
  clearStoredAccessToken()
  localStorage.setItem(AUTH_LOGOUT_KEY, String(Date.now()))
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
}
