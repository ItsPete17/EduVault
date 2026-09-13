import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { AuthContext } from '@/features/auth/auth-context'
import { AdminReviewDetailPage } from '@/pages/AdminReviewDetailPage'
import { AttachmentManager } from '@/components/attachment-manager'
import { getResource } from '@/services/resources'
import { getResourceFiles, getResourceFilePolicy, uploadResourceFile } from '@/services/resource-files'
import { getResourceReviews, reviewResource } from '@/services/reviews'
import { auth, account, resource, file } from './fixtures'

vi.mock('@/services/resources', () => ({ getResource: vi.fn() }))
vi.mock('@/services/resource-files', () => ({ getResourceFiles: vi.fn(), getResourceFilePolicy: vi.fn(), uploadResourceFile: vi.fn(), downloadResourceFile: vi.fn(), deleteResourceFile: vi.fn(), previewResourceFile: vi.fn() }))
vi.mock('@/services/reviews', () => ({ getResourceReviews: vi.fn(), reviewResource: vi.fn() }))
vi.mock('@/services/learning', () => ({ knowledgeStatus: vi.fn().mockResolvedValue({status:'ready',chunk_count:1,error_summary:null}) }))
beforeEach(() => {
  vi.mocked(getResource).mockResolvedValue({ ...resource, status: 'pending' })
  vi.mocked(getResourceFiles).mockResolvedValue([file])
  vi.mocked(getResourceFilePolicy).mockResolvedValue({ allowedExtensions: ['pdf'], maxUploadSizeBytes: 100, maxUploadSizeMb: 1 })
  vi.mocked(getResourceReviews).mockResolvedValue([])
})

test.each(['mp4','pdf','zip'])('%s keeps the correct separate attachment actions', async (extension) => {
  vi.mocked(getResourceFiles).mockResolvedValue([{...file,extension,originalFilename:`lesson.${extension}`}])
  render(<AuthContext.Provider value={auth()}><MemoryRouter><AttachmentManager resource={resource} canManage={false} /></MemoryRouter></AuthContext.Provider>)
  expect(await screen.findByRole('button',{name:'Download'})).toBeInTheDocument()
  expect(Boolean(screen.queryByRole('button',{name:'Watch'}))).toBe(extension==='mp4')
  expect(Boolean(screen.queryByRole('button',{name:'Preview'}))).toBe(extension==='pdf')
})
test('reject dialog requires meaningful reason and blocks duplicate submit', async () => {
  vi.mocked(reviewResource).mockReturnValue(new Promise(() => {}))
  render(<AuthContext.Provider value={auth({ user: { ...account, role: 'admin' } })}><MemoryRouter initialEntries={['/admin/reviews/1']}><Routes><Route path="/admin/reviews/:resourceId" element={<AdminReviewDetailPage />} /></Routes></MemoryRouter></AuthContext.Provider>)
  await userEvent.click(await screen.findByRole('button', { name: 'Reject with feedback' }))
  const dialog = screen.getByRole('dialog', { name: 'Reject with feedback' })
  const submit = within(dialog).getByRole('button', { name: 'Reject resource' })
  expect(submit).toBeDisabled()
  await userEvent.type(screen.getByLabelText('Feedback for the lecturer'), 'short')
  expect(submit).toBeDisabled()
  await userEvent.type(screen.getByLabelText('Feedback for the lecturer'), ' but now meaningful')
  await userEvent.dblClick(submit)
  await waitFor(() => expect(reviewResource).toHaveBeenCalledOnce())
  expect(within(dialog).getByRole('button', { name: /Rejecting/ })).toBeDisabled()
})
test.each([['malware.exe', 5, 'File type is not supported.'], ['large.pdf', 101, 'File exceeds the 1 MB upload limit.']])('file UI rejects %s before upload', async (name, size, message) => {
  const { container } = render(<AuthContext.Provider value={auth({ user: { ...account, id: 2, role: 'lecturer' } })}><MemoryRouter><AttachmentManager resource={{ ...resource, status: 'pending' }} canManage /></MemoryRouter></AuthContext.Provider>)
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  await waitFor(() => expect(input).toBeEnabled())
  fireEvent.change(input, { target: { files: [new File(['x'.repeat(Number(size))], String(name))] } })
  expect(await screen.findByRole('alert')).toHaveTextContent(String(message))
  expect(uploadResourceFile).not.toHaveBeenCalled()
})
