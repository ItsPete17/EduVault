import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type {
  DownloadHistoryItem,
  DownloadHistoryPage,
  DownloadHistoryQuery,
  ResourceStatus,
} from '@/types/resource'

type ApiDownloadHistoryItem = {
  id: number
  downloaded_at: string
  available: boolean
  snapshot: {
    resource_title: string
    category_name: string | null
    subject_name: string | null
    subject_code: string | null
    original_filename: string | null
    extension: string | null
    file_size: number | null
  } | null
  resource: {
    id: number
    title: string
    status: ResourceStatus
    category: { id: number; name: string; slug: string }
    subject: { id: number; name: string; code: string }
  } | null
  file: {
    id: number
    original_filename: string
    extension: string
    file_size: number
  } | null
}

type ApiDownloadHistoryPage = {
  items: ApiDownloadHistoryItem[]
  page: number
  size: number
  total: number
  pages: number
}

const mapHistoryItem = (item: ApiDownloadHistoryItem): DownloadHistoryItem => ({
  id: item.id,
  downloadedAt: item.downloaded_at,
  available: item.available,
  snapshot: item.snapshot ? {
    resourceTitle: item.snapshot.resource_title,
    categoryName: item.snapshot.category_name,
    subjectName: item.snapshot.subject_name,
    subjectCode: item.snapshot.subject_code,
    originalFilename: item.snapshot.original_filename,
    extension: item.snapshot.extension,
    fileSize: item.snapshot.file_size,
  } : null,
  resource: item.resource,
  file: item.file ? {
    id: item.file.id,
    originalFilename: item.file.original_filename,
    extension: item.file.extension,
    fileSize: item.file.file_size,
  } : null,
})

export async function getDownloadHistory(
  query: DownloadHistoryQuery = {},
): Promise<DownloadHistoryPage> {
  const params: Record<string, string | number> = {}
  if (query.search) params.search = query.search
  if (query.page) params.page = query.page
  if (query.size) params.size = query.size
  if (query.sort) params.sort = query.sort
  try {
    const response = await apiClient.get<ApiDownloadHistoryPage>('/download-history', { params })
    return { ...response.data, items: response.data.items.map(mapHistoryItem) }
  } catch (error) {
    throw toApiError(error, 'Download history could not be loaded.')
  }
}
