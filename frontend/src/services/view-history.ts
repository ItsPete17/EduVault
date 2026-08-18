import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import { mapResource, type ApiResource } from '@/services/resources'
import type { EngagementQuery, ViewHistoryItem, ViewHistoryPage } from '@/types/resource'

type ApiViewHistoryItem = {
  id: number
  viewed_at: string
  available: boolean
  resource: ApiResource | null
}

type ApiViewHistoryPage = {
  items: ApiViewHistoryItem[]
  page: number
  size: number
  total: number
  pages: number
}

export async function getViewHistory(
  query: EngagementQuery = {},
): Promise<ViewHistoryPage> {
  const params = {
    ...(query.search ? { search: query.search } : {}),
    ...(query.page ? { page: query.page } : {}),
    ...(query.size ? { size: query.size } : {}),
    ...(query.sort ? { sort: query.sort } : {}),
  }
  try {
    const response = await apiClient.get<ApiViewHistoryPage>('/view-history', { params })
    return {
      ...response.data,
      items: response.data.items.map((item): ViewHistoryItem => ({
        id: item.id,
        viewedAt: item.viewed_at,
        available: item.available,
        resource: item.resource ? mapResource(item.resource) : null,
      })),
    }
  } catch (error) {
    throw toApiError(error, 'Recently viewed resources could not be loaded.')
  }
}
