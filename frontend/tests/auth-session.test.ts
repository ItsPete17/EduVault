import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, expect, test, vi } from 'vitest'
import { apiClient, refreshSession, logoutSession } from '@/services/api'
import { clearStoredAccessToken, getStoredAccessToken, storeAccessToken, AUTH_EXPIRED_EVENT } from '@/features/auth/auth-storage'

const { adapter } = vi.hoisted(() => ({ adapter: vi.fn() }))
vi.mock('axios', async (original) => {
  const actual = await original<typeof import('axios')>()
  return { ...actual, default: { ...actual.default, create: (options: object) => {
    const client = actual.default.create(options)
    client.defaults.adapter = adapter
    return client
  } } }
})
function response(config: InternalAxiosRequestConfig, data: unknown) {
  return { config, data, status: 200, statusText: 'OK', headers: new AxiosHeaders() }
}
function denied(config: InternalAxiosRequestConfig) {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, { config, data: {}, status: 401, statusText: 'Unauthorized', headers: new AxiosHeaders() })
}
beforeEach(() => { adapter.mockReset(); clearStoredAccessToken() })

test('simultaneous refresh calls share a single cookie rotation', async () => {
  let finish!: (value: unknown) => void
  adapter.mockImplementation((config) => new Promise((resolve) => { finish = () => resolve(response(config, { access_token: 'refreshed-test-access' })) }))
  const first = refreshSession()
  const second = refreshSession()
  await vi.waitFor(() => expect(adapter).toHaveBeenCalledTimes(1))
  finish(undefined)
  await Promise.all([first, second])
  expect(getStoredAccessToken()).toBe('refreshed-test-access')
  expect(adapter.mock.calls[0][0].withCredentials).toBe(true)
})

test('one expired access request refreshes once and retries with fresh authorization', async () => {
  storeAccessToken('expired-test-access')
  adapter.mockImplementation(async (config) => {
    if (config.url === '/auth/refresh') return response(config, { access_token: 'fresh-test-access' })
    if (config.headers.Authorization === 'Bearer expired-test-access') throw denied(config)
    expect(config.headers.Authorization).toBe('Bearer fresh-test-access')
    return response(config, { ok: true })
  })
  expect((await apiClient.get('/account')).data).toEqual({ ok: true })
  expect(adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh')).toHaveLength(1)
})

test('failed refresh clears authorization without a retry loop', async () => {
  storeAccessToken('revoked-test-access')
  const listener = vi.fn()
  window.addEventListener(AUTH_EXPIRED_EVENT, listener)
  adapter.mockImplementation(async (config) => { throw denied(config) })
  await expect(apiClient.get('/account')).rejects.toSatisfy(axios.isAxiosError)
  expect(adapter).toHaveBeenCalledTimes(2)
  expect(getStoredAccessToken()).toBeNull()
  expect(listener).toHaveBeenCalled()
  window.removeEventListener(AUTH_EXPIRED_EVENT, listener)
})

test('incorrect password does not start session refresh', async () => {
  adapter.mockImplementation(async (config) => { throw denied(config) })
  await expect(apiClient.post('/auth/login', {})).rejects.toSatisfy(axios.isAxiosError)
  expect(adapter).toHaveBeenCalledTimes(1)
})

test('logout reaches the cookie endpoint and clears access memory', async () => {
  storeAccessToken('test-access')
  adapter.mockImplementation(async (config) => response(config, undefined))
  await logoutSession()
  expect(adapter.mock.calls[0][0].url).toBe('/auth/logout')
  expect(getStoredAccessToken()).toBeNull()
})

test('a forbidden retry does not log out a valid refreshed session', async () => {
  storeAccessToken('expired-test-access')
  adapter.mockImplementation(async (config) => {
    if (config.url === '/auth/refresh') return response(config, { access_token: 'fresh-test-access' })
    if (config.headers.Authorization === 'Bearer expired-test-access') throw denied(config)
    throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, undefined, {
      config, data: {}, status: 403, statusText: 'Forbidden', headers: new AxiosHeaders(),
    })
  })
  await expect(apiClient.get('/admin/users')).rejects.toMatchObject({ response: { status: 403 } })
  expect(getStoredAccessToken()).toBe('fresh-test-access')
})
