import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AxiosError, AxiosHeaders } from 'axios'
import { expect, test, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AuthContext, useAuth } from '@/features/auth/auth-context'
import { AuthProvider } from '@/features/auth/auth-provider'
import { ProtectedRoute, RoleRoute } from '@/features/auth/auth-route'
import { AuthenticationError, getCurrentUser } from '@/features/auth/auth-service'
import { getStoredAccessToken, storeAccessToken, SESSION_NOTICE_KEY } from '@/features/auth/auth-storage'
import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { account, auth } from './fixtures'

vi.mock('@/components/auth-page-layout', () => ({ AuthPageLayout: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('@/features/auth/auth-service', async (original) => ({ ...await original<typeof import('@/features/auth/auth-service')>(), getCurrentUser: vi.fn() }))
test('protected route redirects anonymous users to login', () => {
  render(<AuthContext.Provider value={auth({ status: 'anonymous', user: null })}><MemoryRouter initialEntries={['/private']}><Routes><Route element={<ProtectedRoute />}><Route path="/private" element={<p>Private</p>} /></Route><Route path="/login" element={<p>Login destination</p>} /></Routes></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByText('Login destination')).toBeInTheDocument()
})
test('protected route displays session-checking state', () => {
  render(<AuthContext.Provider value={auth({ status: 'checking', user: null })}><MemoryRouter><ProtectedRoute /></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByText('Checking your session')).toBeInTheDocument()
})
test.each(['student', 'lecturer'] as const)('admin route rejects %s accounts', (role) => {
  render(<AuthContext.Provider value={auth({ user: { ...account, role } })}><MemoryRouter initialEntries={['/admin/users']}><Routes><Route element={<RoleRoute allowedRoles={['admin']} />}><Route path="/admin/users" element={<p>Account administration</p>} /></Route><Route path="/access-denied" element={<p>Access denied destination</p>} /></Routes></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByText('Access denied destination')).toBeInTheDocument()
})
test('admin route admits administrator', () => {
  render(<AuthContext.Provider value={auth({ user: { ...account, role: 'admin' } })}><MemoryRouter><Routes><Route element={<RoleRoute allowedRoles={['admin']} />}><Route path="/" element={<p>Admin content</p>} /></Route></Routes></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByText('Admin content')).toBeInTheDocument()
})
test('login has required inputs and presents a controlled authentication error', async () => {
  const login = vi.fn().mockRejectedValue(new AuthenticationError('Invalid email or password.', 'invalid_credentials'))
  render(<AuthContext.Provider value={auth({ status: 'anonymous', user: null, login })}><MemoryRouter><LoginPage /></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByLabelText('Email address')).toBeRequired()
  await userEvent.type(screen.getByLabelText('Email address'), 'student@example.edu')
  await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'wrong-password')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.')
})
test('401 clears both stored tokens and the authenticated provider state', async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(account)
  storeAccessToken('old-test-token', true)
  function Status() { return <p>{useAuth().status}</p> }
  render(<AuthProvider><Status /></AuthProvider>)
  await screen.findByText('authenticated')
  await act(async () => {
    await apiClient.get('/private-test', { adapter: async (config) => {
      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, { status: 401, statusText: 'Unauthorized', data: { detail: 'Could not validate credentials' }, headers: new AxiosHeaders(), config })
    } }).catch(() => undefined)
  })
  await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
  expect(getStoredAccessToken()).toBeNull()
  expect(sessionStorage.getItem(SESSION_NOTICE_KEY)).toContain('deactivated')
})
test.each([403, 404, 409, 422, 429, 500])('API status %i remains controlled', (status) => {
  const error = new AxiosError('failure')
  error.response = { status, statusText: '', data: { detail: status === 500 ? 'private internals' : 'Controlled message' }, headers: new AxiosHeaders(), config: { headers: new AxiosHeaders() } }
  const result = toApiError(error, 'Fallback')
  expect(result.status).toBe(status)
  expect(result.message).not.toContain('private internals')
})
test('network errors remain friendly', () => {
  expect(toApiError(new AxiosError('connection secret'), 'Fallback').message).toContain('API is unavailable')
})

test('successful registration moves directly to sign-in without verification UX', async () => {
  const register = vi.fn().mockResolvedValue({ ...account, email: 'student@example.edu' })
  render(<AuthContext.Provider value={auth({ status: 'anonymous', user: null, register })}><MemoryRouter initialEntries={['/register']}><Routes><Route path="/register" element={<RegisterPage />} /><Route path="/login" element={<LoginPage />} /></Routes></MemoryRouter></AuthContext.Provider>)
  await userEvent.type(screen.getByLabelText('Full name'), 'Test Student')
  await userEvent.type(screen.getByLabelText('Email address'), 'student@example.edu')
  await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'Test passphrase')
  await userEvent.type(screen.getByLabelText('Confirm password'), 'Test passphrase')
  await userEvent.click(screen.getByRole('button', { name: 'Create student account' }))
  expect(register).toHaveBeenCalledWith({ fullName: 'Test Student',email: 'student@example.edu',password: 'Test passphrase' })
  expect(await screen.findByRole('status')).toHaveTextContent('You can sign in now')
  expect(screen.queryByText(/verification|verify your email/i)).not.toBeInTheDocument()
})

test('logout in another tab clears provider state', async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(account)
  storeAccessToken('test-tab-access')
  function Status() { return <p>{useAuth().status}</p> }
  render(<AuthProvider><Status /></AuthProvider>)
  await screen.findByText('authenticated')
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'eduvault-logout', newValue: '1' })))
  expect(screen.getByText('anonymous')).toBeInTheDocument()
  expect(getStoredAccessToken()).toBeNull()
})
