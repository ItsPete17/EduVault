import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { DownloadHistoryCard } from '@/components/download-history-card'
import { PdfPreviewDialog } from '@/components/pdf-preview-dialog'
import { previewResourceFile } from '@/services/resource-files'
import { history, resource, file } from './fixtures'

vi.mock('@/services/resource-files', () => ({ previewResourceFile: vi.fn() }))
test('private history shows only historical snapshot with no current link', () => {
  render(<MemoryRouter><DownloadHistoryCard item={{ ...history, resource: { ...resource, title: 'Confidential Exam Draft', status: 'pending' } }} /></MemoryRouter>)
  expect(screen.getByText('Original approved title')).toBeInTheDocument()
  expect(screen.queryByText('Confidential Exam Draft')).not.toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
test('legacy unknown history does not invent historical details', () => {
  render(<MemoryRouter><DownloadHistoryCard item={{ ...history, snapshot: null }} /></MemoryRouter>)
  expect(screen.getByText('Historical details unavailable')).toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
test('reapproval restores navigation while retaining original snapshot', () => {
  render(<MemoryRouter><DownloadHistoryCard item={{ ...history, available: true, resource }} /></MemoryRouter>)
  expect(screen.getByRole('link')).toHaveAttribute('href', '/resources/1')
  expect(screen.getByText('Original approved title')).toBeInTheDocument()
})
test('deleted file keeps its historical filename', () => {
  render(<MemoryRouter><DownloadHistoryCard item={history} /></MemoryRouter>)
  expect(screen.getByText('notes.pdf')).toBeInTheDocument()
})
test('PDF preview revokes its Blob URL on close', async () => {
  vi.mocked(previewResourceFile).mockResolvedValue('blob:secure-preview')
  const { unmount } = render(<PdfPreviewDialog resourceId={1} file={file} onClose={vi.fn()} onDownload={vi.fn()} downloading={false} />)
  expect(await screen.findByTitle('PDF preview of notes.pdf')).toHaveAttribute('src', 'blob:secure-preview')
  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:secure-preview')
})
test('late PDF response after unmount is revoked too', async () => {
  let resolve!: (url: string) => void
  vi.mocked(previewResourceFile).mockReturnValue(new Promise((done) => { resolve = done }))
  const { unmount } = render(<PdfPreviewDialog resourceId={1} file={file} onClose={vi.fn()} onDownload={vi.fn()} downloading={false} />)
  unmount()
  await act(async () => resolve('blob:late'))
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:late'))
})
test('preview API errors are presented without a broken iframe', async () => {
  vi.mocked(previewResourceFile).mockRejectedValue(new Error('Preview unavailable'))
  render(<PdfPreviewDialog resourceId={1} file={file} onClose={vi.fn()} onDownload={vi.fn()} downloading={false} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Preview unavailable')
  expect(screen.queryByTitle('PDF preview of notes.pdf')).not.toBeInTheDocument()
})
