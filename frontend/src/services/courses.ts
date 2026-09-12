import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'

// The course API uses snake_case; React state consistently uses camelCase.
// Only JSON objects/arrays cross this boundary (never blobs or Date instances).
function mapKeys(value: unknown, keyMapper: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => mapKeys(item, keyMapper))
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [keyMapper(key), mapKeys(item, keyMapper)]))
  }
  return value
}

async function request<T>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown): Promise<T> {
  try {
    const response = await apiClient.request({ method, url: path, data: mapKeys(data, (key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)) })
    return mapKeys(response.data, (key) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())) as T
  } catch (error) { throw toApiError(error, 'Unable to complete this class workspace request.') }
}

export const courseApi = {
  get: <T>(path: string) => request<T>('get', path),
  post: <T = void>(path: string, data?: unknown) => request<T>('post', path, data),
  put: <T = void>(path: string, data: unknown) => request<T>('put', path, data),
  patch: <T = void>(path: string, data?: unknown) => request<T>('patch', path, data),
  delete: (path: string) => request<void>('delete', path),
}

export function courseUrl(path: string, params: Record<string, string | number | boolean | undefined> = {}): string {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), String(value))
  })
  return `${path}?${query}`
}
