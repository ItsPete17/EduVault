import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AccountSettingsPage } from '@/pages/AccountSettingsPage'
import { AccountRecoveryPage } from '@/pages/AccountRecoveryPage'
import { AdminLecturerRequestsPage } from '@/pages/AdminLecturerRequestsPage'
import { AdminSecuritySummary } from '@/components/account/admin-security-summary'
import { GoogleButton } from '@/components/account/google-button'
import { SessionList } from '@/components/account/session-list'
import { LecturerRequests } from '@/components/account/lecturer-requests'
import { accountApi, startGoogle, type AccountProfile } from '@/features/account/account-service'
import { getStoredAccessToken, storeAccessToken, AUTH_EXPIRED_EVENT } from '@/features/auth/auth-storage'

vi.mock('@/components/auth-page-layout', () => ({ AuthPageLayout: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('@/features/account/account-service', async (original) => ({ ...await original<typeof import('@/features/account/account-service')>(), accountApi: vi.fn(), startGoogle: vi.fn() }))

const profile: AccountProfile = { id: 1, full_name: 'Taylor Student', email: 'student@example.edu', role: 'student', is_active: true, email_verified_at: '2026-09-12T00:00:00Z', created_at: '2026-08-01T00:00:00Z', last_login_at: null, password_changed_at: null, has_password: true, google_connected: false, active_session_count: 2 }
const request = { id: 4, user_id: 1, full_name: 'Taylor Student', email: profile.email, reason: 'I teach computer science at the university.', department: 'Computing', staff_identifier: 'STAFF1', status: 'pending', review_reason: null, created_at: profile.created_at, reviewed_at: null }
const sessions = [{ id: 'current', current: true, device_label: 'Chrome on Windows', auth_method: 'password', created_at: profile.created_at, last_seen_at: profile.created_at, expires_at: '2026-10-01T00:00:00Z' }, { id: 'other', current: false, device_label: 'Firefox on Linux', auth_method: 'google', created_at: profile.created_at, last_seen_at: profile.created_at, expires_at: '2026-10-01T00:00:00Z' }]
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, size: 10, pages: 1 })
let currentProfile = { ...profile }
let requests: unknown[] = []
let googleEnabled = false
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(startGoogle).mockResolvedValue(undefined)
  currentProfile = { ...profile }; requests = []; googleEnabled = false
  window.history.replaceState({}, '', '/')
  vi.mocked(accountApi).mockImplementation(async (method, path) => {
    if (method !== 'GET') return { message: 'If an eligible account exists, an email with the next step has been sent.' } as never
    if (path === '/account' || path.endsWith('/security')) return currentProfile as never
    if (path === '/account/sessions') return sessions as never
    if (path.includes('lecturer-requests')) return page(requests) as never
    if (path === '/auth/google/config') return { enabled: googleEnabled } as never
    throw new Error('Unexpected test API: ' + path)
  })
})
function settings(tab = 'profile') { return render(<MemoryRouter initialEntries={['/settings?tab=' + tab]}><AccountSettingsPage /></MemoryRouter>) }
async function fillPassword(label: string, value: string) { await userEvent.type(screen.getByLabelText(label, { exact: true }), value) }

test('profile shows safe account state and saves only full name', async () => {
  settings()
  expect(await screen.findByText('student@example.edu')).toBeInTheDocument()
  expect(screen.getByText('Verified')).toBeInTheDocument()
  const input = screen.getByLabelText('Full name')
  await userEvent.clear(input); await userEvent.type(input, 'Updated Student')
  await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
  await waitFor(() => expect(accountApi).toHaveBeenCalledWith('PATCH', '/account', { full_name: 'Updated Student' }))
  expect(await screen.findByText('Profile updated.')).toBeInTheDocument()
})

test('profile errors are displayed with retry', async () => {
  vi.mocked(accountApi).mockRejectedValueOnce(new Error('offline'))
  settings()
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be completed')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
})

test('change password confirms new password and uses current proof', async () => {
  settings('security')
  await screen.findByLabelText('Current password')
  await fillPassword('Current password', 'Current passphrase')
  await fillPassword('New password', 'A different passphrase')
  await fillPassword('Confirm new password', 'A different passphrase')
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
  await waitFor(() => expect(accountApi).toHaveBeenCalledWith('POST', '/account/password', { current_password: 'Current passphrase', new_password: 'A different passphrase' }))
  expect(await screen.findByText(/Other sessions have been signed out/)).toBeInTheDocument()
  expect(screen.getByLabelText('Current password')).toHaveValue('')
})

test('change password rejects confirmation mismatch locally', async () => {
  settings('security')
  await screen.findByLabelText('Current password')
  await fillPassword('Current password', 'Current passphrase')
  await fillPassword('New password', 'A different passphrase')
  await fillPassword('Confirm new password', 'Not the same')
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match')
  expect(vi.mocked(accountApi).mock.calls.some(([method]) => method === 'POST')).toBe(false)
})

test('Google-only accounts establish password through verified recovery', async () => {
  currentProfile.has_password = false; currentProfile.google_connected = true
  settings('security')
  expect(await screen.findByRole('link', { name: 'password recovery' })).toHaveAttribute('href', '/forgot-password')
  expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
})

test.each(['forgot', 'resend'] as const)('%s email UX is neutral', async (mode) => {
  render(<MemoryRouter><AccountRecoveryPage mode={mode} /></MemoryRouter>)
  await fillPassword('Email address', 'unknown@example.edu')
  await userEvent.click(screen.getByRole('button', { name: 'Send email' }))
  expect(await screen.findByRole('status')).toHaveTextContent('If an eligible account exists')
  expect(screen.queryByText(/Account not found/)).not.toBeInTheDocument()
})

test('verification strips token fragment and succeeds only on explicit confirmation', async () => {
  window.history.replaceState({}, '', '/verify-email#token=verification-test-token')
  render(<MemoryRouter><AccountRecoveryPage mode="verify" /></MemoryRouter>)
  expect(window.location.hash).toBe('')
  expect(accountApi).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Verify email' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/auth/verify-email', { token: 'verification-test-token' })
  expect(await screen.findByRole('status')).toBeInTheDocument()
})

test('verification handles invalid token error without exposing token', async () => {
  window.history.replaceState({}, '', '/verify-email#token=secret-test-token')
  vi.mocked(accountApi).mockRejectedValueOnce(new Error('invalid'))
  render(<MemoryRouter><AccountRecoveryPage mode="verify" /></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'Verify email' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be completed')
  expect(document.body.textContent).not.toContain('secret-test-token')
})

test('missing verification token directs user to resend', () => {
  render(<MemoryRouter><AccountRecoveryPage mode="verify" /></MemoryRouter>)
  expect(screen.getByRole('alert')).toHaveTextContent('missing its token')
  expect(screen.queryByRole('button', { name: 'Verify email' })).not.toBeInTheDocument()
})

test('reset password sends token and clears current client authorization', async () => {
  window.history.replaceState({}, '', '/reset-password#token=reset-test-token')
  storeAccessToken('existing-test-access')
  render(<MemoryRouter><AccountRecoveryPage mode="reset" /></MemoryRouter>)
  await fillPassword('New password', 'New reset passphrase')
  await fillPassword('Confirm new password', 'New reset passphrase')
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/auth/reset-password', { token: 'reset-test-token', new_password: 'New reset passphrase' })
  await waitFor(() => expect(getStoredAccessToken()).toBeNull())
})

test('access token is not persisted in browser storage', () => {
  storeAccessToken('secret-access', true)
  expect(getStoredAccessToken()).toBe('secret-access')
  expect(localStorage.getItem('eduvault-access-token')).toBeNull()
  expect(sessionStorage.getItem('eduvault-session-token')).toBeNull()
})

test('Google button is controlled when unconfigured', async () => {
  render(<GoogleButton />)
  expect(await screen.findByText(/not configured/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('configured Google button starts selected Remember Me flow', async () => {
  googleEnabled = true
  render(<GoogleButton remember />)
  await userEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }))
  expect(startGoogle).toHaveBeenCalledWith('login', true, undefined)
})

test('connected-account linking sends proof but does not edit email or role', async () => {
  googleEnabled = true
  settings('accounts')
  await screen.findByLabelText('Current password for account changes')
  await fillPassword('Current password for account changes', 'Current passphrase')
  await userEvent.click(await screen.findByRole('button', { name: 'Connect Google' }))
  expect(startGoogle).toHaveBeenCalledWith('link', false, 'Current passphrase')
})

test('Google-only unlink is blocked in the UI', async () => {
  currentProfile.has_password = false; currentProfile.google_connected = true
  settings('accounts')
  expect(await screen.findByText(/Set up a password in Security/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Disconnect Google' })).not.toBeInTheDocument()
})

test('Google disconnect needs password and confirmation', async () => {
  currentProfile.google_connected = true
  settings('accounts')
  const disconnect = await screen.findByRole('button', { name: 'Disconnect Google' })
  expect(disconnect).toBeDisabled()
  await fillPassword('Current password for account changes', 'Current passphrase')
  await userEvent.click(disconnect)
  await userEvent.click(screen.getByRole('button', { name: 'Confirm disconnect' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/account/google/disconnect', { current_password: 'Current passphrase' })
})

test('session list identifies current device and confirms targeted revocation', async () => {
  render(<SessionList />)
  expect(await screen.findByText('Chrome on Windows · This session')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Revoke session' }))
  expect(accountApi).not.toHaveBeenCalledWith('DELETE', '/account/sessions/other', undefined)
  await userEvent.click(screen.getByRole('button', { name: 'Confirm sign out' }))
  expect(accountApi).toHaveBeenCalledWith('DELETE', '/account/sessions/other')
})

test('logout all confirms and signals other frontend auth listeners', async () => {
  const listener = vi.fn()
  window.addEventListener(AUTH_EXPIRED_EVENT, listener)
  render(<SessionList />)
  await screen.findByText('Chrome on Windows · This session')
  await userEvent.click(screen.getByRole('button', { name: 'Sign out all devices' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm sign out' }))
  await waitFor(() => expect(listener).toHaveBeenCalled())
  expect(accountApi).toHaveBeenCalledWith('POST', '/account/sessions/revoke-all')
  window.removeEventListener(AUTH_EXPIRED_EVENT, listener)
})

test('lecturer application submits modest fields and retains history', async () => {
  render(<LecturerRequests canApply />)
  await screen.findByText('No requests yet.')
  await userEvent.type(screen.getByLabelText('Reason for your request'), 'I teach undergraduate computer science.')
  await userEvent.type(screen.getByLabelText('Department (optional)'), 'Computing')
  await userEvent.click(screen.getByRole('button', { name: 'Submit lecturer request' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/account/lecturer-requests', { reason: 'I teach undergraduate computer science.', department: 'Computing', staff_identifier: null })
})

test('pending lecturer request is visible and can be cancelled', async () => {
  requests = [request]
  render(<LecturerRequests canApply />)
  await screen.findByText(request.reason)
  expect(screen.getByRole('button', { name: 'Submit lecturer request' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/account/lecturer-requests/4/cancel', undefined)
})

test.each(['approved', 'rejected'])('Admin reviews lecturer request as %s', async (decision) => {
  requests = [request]
  render(<AdminLecturerRequestsPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Review request' }))
  fireEvent.change(screen.getByLabelText('Decision'), { target: { value: decision } })
  await userEvent.type(screen.getByLabelText('Review feedback'), 'Department review completed.')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm decision' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/admin/lecturer-requests/4/review', { decision, reason: 'Department review completed.' })
})

test('Admin security details show only safe summary and reset action', async () => {
  render(<AdminSecuritySummary userId={1} readOnly={false} />)
  expect(await screen.findByText('Verified')).toBeInTheDocument()
  expect(screen.getByText('Password')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Send password reset' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/admin/users/1/send-password-reset')
  expect(document.body.textContent).not.toContain('hashed_password')
})

test('Admin session revocation requires confirmation', async () => {
  render(<AdminSecuritySummary userId={1} readOnly={false} />)
  await screen.findByText('Verified')
  await userEvent.click(screen.getByRole('button', { name: 'Revoke all sessions' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm revocation' }))
  expect(accountApi).toHaveBeenCalledWith('POST', '/admin/users/1/revoke-sessions')
})

test('Admin accounts remain read-only in security details', async () => {
  render(<AdminSecuritySummary userId={1} readOnly />)
  await screen.findByText('Verified')
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
