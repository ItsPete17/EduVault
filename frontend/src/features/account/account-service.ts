import axios from 'axios'
import { apiClient } from '@/services/api'

export type AccountProfile = {
  id: number; full_name: string; email: string; role: 'student' | 'lecturer' | 'admin'
  is_active: boolean; email_verified_at: string | null; created_at: string
  last_login_at: string | null; password_changed_at: string | null
  has_password: boolean; google_connected: boolean; active_session_count?: number
}
export type AccountSession = {
  id: string; current: boolean; device_label: string; auth_method: string
  created_at: string; last_seen_at: string; expires_at: string
}
export type LecturerRequest = {
  id: number; user_id: number; full_name: string; email: string; reason: string
  department: string | null; staff_identifier: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  review_reason: string | null; reviewed_at: string | null; created_at: string
}
export type AccountPage<T> = { items: T[]; total: number; pages: number; page: number; size: number }
export async function accountApi<T>(method: string, url: string, data?: unknown): Promise<T> {
  return (await apiClient.request<T>({ method, url, data })).data
}
export function accountError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (error.response?.status === 422) return 'Please check the information you entered.'
    if (error.response?.status === 429) return 'Too many attempts. Please wait and try again.'
  }
  return 'This action could not be completed. Please try again.'
}
export async function startGoogle(purpose: 'login' | 'link', remember = false, password?: string) {
  const result = await accountApi<{ authorization_url: string }>('POST', '/auth/google/start', {
    purpose, remember_me: remember, ...(password ? { current_password: password } : {}),
  })
  const url = new URL(result.authorization_url)
  if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com') throw new Error('Invalid sign-in destination')
  window.location.assign(url.href)
}
