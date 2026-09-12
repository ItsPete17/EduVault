import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { AdminUsersPage } from '@/pages/AdminUsersPage'
import { AccountManageDialog } from '@/components/account-manage-dialog'
vi.mock('@/components/account/admin-security-summary', () => ({ AdminSecuritySummary: () => <p>Security summary tested separately</p> }))
import { getAdminUsers, updateAdminUser } from '@/services/admin-users'
import { account } from './fixtures'

vi.mock('@/services/admin-users', () => ({ getAdminUsers: vi.fn(), updateAdminUser: vi.fn() }))
beforeEach(() => {
  vi.mocked(getAdminUsers).mockResolvedValue({ items: [account], total: 1, page: 1, size: 12, pages: 1 })
  vi.mocked(updateAdminUser).mockResolvedValue(account)
})
test('loads account rows and sends role/status/search filters', async () => {
  const user = userEvent.setup()
  render(<AdminUsersPage />)
  expect(screen.getByLabelText('Loading users')).toBeInTheDocument()
  expect(await screen.findByText(account.email)).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Filter users by role'), 'lecturer')
  await user.selectOptions(screen.getByLabelText('Filter users by status'), 'false')
  await user.type(screen.getByLabelText('Search users'), 'taylor')
  await waitFor(() => expect(getAdminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'lecturer', isActive: false, search: 'taylor', page: 1 })))
})
test('paginates accounts', async () => {
  vi.mocked(getAdminUsers).mockResolvedValue({ items: [account], total: 13, page: 1, size: 12, pages: 2 })
  render(<AdminUsersPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
  await waitFor(() => expect(getAdminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })))
})
test('shows empty results', async () => {
  vi.mocked(getAdminUsers).mockResolvedValue({ items: [], total: 0, page: 1, size: 12, pages: 0 })
  render(<AdminUsersPage />)
  expect(await screen.findByText('No accounts match these filters.')).toBeInTheDocument()
})
test('shows controlled errors and retries', async () => {
  vi.mocked(getAdminUsers).mockRejectedValueOnce(new Error('Accounts unavailable'))
  render(<AdminUsersPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Accounts unavailable')
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(account.email)).toBeInTheDocument()
})
test('admin accounts expose no mutable controls or admin creation', () => {
  render(<AccountManageDialog account={{ ...account, role: 'admin' }} onClose={vi.fn()} onSaved={vi.fn()} />)
  expect(screen.getByText(/Administrator accounts are read-only/)).toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Confirm changes' })).not.toBeInTheDocument()
})
test('lecturer ownership disables demotion but leaves activation available', () => {
  render(<AccountManageDialog account={{ ...account, role: 'lecturer', ownedResourceCount: 2 }} onClose={vi.fn()} onSaved={vi.fn()} />)
  expect(screen.getByLabelText('Account role')).toBeDisabled()
  expect(screen.getByLabelText('Account status')).toBeEnabled()
  expect(screen.getByText(/Demotion is blocked/)).toBeInTheDocument()
})
test('normal account roles exclude admin and changes require confirmation', async () => {
  const onSaved = vi.fn()
  render(<AccountManageDialog account={account} onClose={vi.fn()} onSaved={onSaved} />)
  expect(screen.queryByRole('option', { name: 'Administrator' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm changes' })).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText('Account role'), 'lecturer')
  expect(updateAdminUser).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Confirm changes' }))
  expect(updateAdminUser).toHaveBeenCalledWith(1, { role: 'lecturer', isActive: undefined })
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
})
test('blocked update error is actionable and does not close dialog', async () => {
  vi.mocked(updateAdminUser).mockRejectedValueOnce(new Error('This lecturer owns resources'))
  const saved = vi.fn()
  render(<AccountManageDialog account={account} onClose={vi.fn()} onSaved={saved} />)
  await userEvent.selectOptions(screen.getByLabelText('Account status'), 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm changes' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('owns resources')
  expect(saved).not.toHaveBeenCalled()
})
test('pending changes cannot be submitted twice', async () => {
  vi.mocked(updateAdminUser).mockReturnValueOnce(new Promise(() => {}))
  render(<AccountManageDialog account={account} onClose={vi.fn()} onSaved={vi.fn()} />)
  await userEvent.selectOptions(screen.getByLabelText('Account status'), 'false')
  await userEvent.dblClick(screen.getByRole('button', { name: 'Confirm changes' }))
  expect(updateAdminUser).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled()
})
