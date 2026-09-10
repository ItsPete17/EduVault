import axios from 'axios'

import {
  AUTH_EXPIRED_EVENT,
  clearStoredAccessToken,
  getStoredAccessToken,
  SESSION_NOTICE_KEY,
} from '@/features/auth/auth-storage'

export type HealthResponse = {
  status: 'ok'
  service: string
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1',
  headers: {
    Accept: 'application/json',
  },
  timeout: 5000,
})

apiClient.interceptors.request.use((config) => {
  const token = getStoredAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error)
      && error.response?.status === 401
      && error.config?.url !== '/auth/login'
    ) {
      clearStoredAccessToken()
      sessionStorage.setItem(SESSION_NOTICE_KEY, 'Your session is no longer valid. Sign in again; if your account was deactivated, contact an administrator.')
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    }
    return Promise.reject(error)
  },
)

export async function getHealth(): Promise<HealthResponse> {
  const response = await apiClient.get<HealthResponse>('/health')
  return response.data
}
