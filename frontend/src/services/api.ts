import axios from 'axios'
import {
  AUTH_EXPIRED_EVENT, clearStoredAccessToken, getStoredAccessToken,
  storeAccessToken, SESSION_NOTICE_KEY,
} from '@/features/auth/auth-storage'

export type HealthResponse = { status: 'ok'; service: string }
const options = {
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1',
  headers: { Accept: 'application/json' }, timeout: 10000, withCredentials: true,
}
export const apiClient = axios.create(options)
// No interceptors here: refresh cannot recursively refresh itself.
const sessionClient = axios.create(options)
let refreshFlight: Promise<void> | null = null
let authGeneration = 0

export function refreshSession(): Promise<void> {
  if (!refreshFlight) {
    const generation = authGeneration
    const refresh = async () => {
      const { data } = await sessionClient.post<{ access_token: string }>('/auth/refresh')
      if (generation === authGeneration) storeAccessToken(data.access_token)
    }
    // Coordinate rotating cookies across tabs where Web Locks are available.
    refreshFlight = (navigator.locks
      ? navigator.locks.request('eduvault-refresh', refresh)
      : refresh()).finally(() => { refreshFlight = null })
  }
  return refreshFlight
}

export async function logoutSession(): Promise<void> {
  authGeneration += 1
  try {
    // Finish any in-flight rotation before revoking its current cookie.
    await refreshFlight?.catch(() => undefined)
    await sessionClient.post('/auth/logout')
  } finally { clearStoredAccessToken() }
}

function expireAuth() {
  clearStoredAccessToken()
  sessionStorage.setItem(SESSION_NOTICE_KEY, 'Your session is no longer valid. Sign in again; if your account was deactivated, contact an administrator.')
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
}
apiClient.interceptors.request.use((config) => {
  const token = getStoredAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  else delete config.headers.Authorization
  return config
})
apiClient.interceptors.response.use((response) => response, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
    const config = error.config as typeof error.config & { identityRetried?: boolean }
    const identityOperation = config.url?.startsWith('/auth/') && config.url !== '/auth/me'
    if (!identityOperation && !config.identityRetried) {
      config.identityRetried = true
      try {
        await refreshSession()
      } catch {
        expireAuth()
        return Promise.reject(error)
      }
      // A retried 403/404/500 is not evidence that authentication expired.
      return apiClient.request(config)
    } else if (!identityOperation) { expireAuth() }
  }
  return Promise.reject(error)
})
export async function getHealth(): Promise<HealthResponse> {
  return (await apiClient.get<HealthResponse>('/health')).data
}
