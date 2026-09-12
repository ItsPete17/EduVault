import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { AuthContext } from '@/features/auth/auth-context'
import { LibraryPage } from '@/pages/LibraryPage'
import { ResourceDetailPage } from '@/pages/ResourceDetailPage'
import { getCategories, getSubjects } from '@/services/catalog'
import { getResource, getResources, recordResourceView } from '@/services/resources'
import { getSavedResourceIds, saveResource, removeSavedResource } from '@/services/saved-resources'
import { auth, resource } from './fixtures'

vi.mock('@/services/catalog', () => ({ getCategories: vi.fn(), getSubjects: vi.fn() }))
vi.mock('@/services/resources', () => ({ getResource: vi.fn(), getResources: vi.fn(), recordResourceView: vi.fn() }))
vi.mock('@/services/saved-resources', () => ({ getSavedResourceIds: vi.fn(), saveResource: vi.fn(), removeSavedResource: vi.fn() }))
vi.mock('@/components/attachment-manager', () => ({ AttachmentManager: () => null }))
vi.mock('@/components/review-history', () => ({ ReviewHistory: () => null }))
vi.mock('@/services/courses', async (original) => ({ ...await original<typeof import('@/services/courses')>(), courseApi: { get: vi.fn().mockResolvedValue({ items: [], total: 0, pages: 0, page: 1, size: 20 }) } }))
beforeEach(() => {
  vi.mocked(getCategories).mockResolvedValue([{ ...resource.category, description: null, createdAt: resource.createdAt }])
  vi.mocked(getSubjects).mockResolvedValue([{ ...resource.subject, description: null, createdAt: resource.createdAt }])
  vi.mocked(getResources).mockResolvedValue({ items: [], total: 0, page: 1, size: 12, pages: 0 })
  vi.mocked(getResource).mockResolvedValue(resource)
  vi.mocked(recordResourceView).mockResolvedValue(true)
  vi.mocked(getSavedResourceIds).mockResolvedValue([])
  vi.mocked(saveResource).mockResolvedValue({ id: 1, savedAt: resource.createdAt, resource })
  vi.mocked(removeSavedResource).mockResolvedValue(undefined)
})
test('library presents loading and empty states', async () => {
  render(<AuthContext.Provider value={auth()}><MemoryRouter><LibraryPage /></MemoryRouter></AuthContext.Provider>)
  expect(screen.getByText(/Loading resources/)).toBeInTheDocument()
  expect(await screen.findByText('No resources match your current filters')).toBeInTheDocument()
})
test('library presents API errors', async () => {
  vi.mocked(getResources).mockRejectedValueOnce(new Error('Library unavailable'))
  render(<AuthContext.Provider value={auth()}><MemoryRouter><LibraryPage /></MemoryRouter></AuthContext.Provider>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Library unavailable')
})
test('library search and filters reach the API and reset pagination', async () => {
  render(<AuthContext.Provider value={auth()}><MemoryRouter initialEntries={['/library?page=3']}><LibraryPage /></MemoryRouter></AuthContext.Provider>)
  await waitFor(() => expect(screen.getByLabelText('Filter by category')).toBeEnabled())
  await userEvent.selectOptions(screen.getByLabelText('Filter by category'), '1')
  await userEvent.selectOptions(screen.getByLabelText('Filter by subject'), '1')
  await userEvent.type(screen.getByLabelText('Search learning resources'), 'database')
  await waitFor(() => expect(getResources).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'database', categoryId: 1, subjectId: 1, page: 1 })))
})
test('resource save/remove button reflects completed actions', async () => {
  render(<AuthContext.Provider value={auth()}><MemoryRouter initialEntries={['/resources/1']}><Routes><Route path="/resources/:resourceId" element={<ResourceDetailPage />} /></Routes></MemoryRouter></AuthContext.Provider>)
  await userEvent.click(await screen.findByRole('button', { name: 'Save resource' }))
  const remove = await screen.findByRole('button', { name: /Saved.*Remove/ })
  expect(remove).toHaveAttribute('aria-pressed', 'true')
  expect(saveResource).toHaveBeenCalledWith(1)
  await userEvent.click(remove)
  expect(await screen.findByRole('button', { name: 'Save resource' })).toHaveAttribute('aria-pressed', 'false')
  expect(removeSavedResource).toHaveBeenCalledWith(1)
})
