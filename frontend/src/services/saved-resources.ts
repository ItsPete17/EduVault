import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import { mapResource, type ApiResource } from '@/services/resources'
import type {
  EngagementQuery,
  SavedResourceItem,
  SavedResourcePage,
} from '@/types/resource'

type ApiSavedResource = {
  id: number
  saved_at: string
  resource: ApiResource
}

type ApiSavedResourcePage = {
  items: ApiSavedResource[]
  page: number
  size: number
  total: number
  pages: number
}

const mapSaved = (item: ApiSavedResource): SavedResourceItem => ({
  id: item.id,
  savedAt: item.saved_at,
  resource: mapResource(item.resource),
})

const params = (query: EngagementQuery) => ({
  ...(query.search ? { search: query.search } : {}),
  ...(query.page ? { page: query.page } : {}),
  ...(query.size ? { size: query.size } : {}),
  ...(query.sort ? { sort: query.sort } : {}),
})

export async function getSavedResources(
  query: EngagementQuery = {},
): Promise<SavedResourcePage> {
  try {
    const response = await apiClient.get<ApiSavedResourcePage>('/saved-resources', {
      params: params(query),
    })
    return { ...response.data, items: response.data.items.map(mapSaved) }
  } catch (error) {
    throw toApiError(error, 'Saved resources could not be loaded.')
  }
}

export async function getSavedResourceIds(resourceIds: number[]): Promise<number[]> {
  if (!resourceIds.length) return []
  try {
    const response = await apiClient.get<{ resource_ids: number[] }>('/saved-resources/status', {
      params: { resource_ids: resourceIds.join(',') },
    })
    return response.data.resource_ids
  } catch (error) {
    throw toApiError(error, 'Saved status could not be loaded.')
  }
}

export async function saveResource(resourceId: number): Promise<SavedResourceItem> {
  try {
    const response = await apiClient.post<ApiSavedResource>(`/saved-resources/${resourceId}`)
    return mapSaved(response.data)
  } catch (error) {
    throw toApiError(error, 'This resource could not be saved.')
  }
}

export async function removeSavedResource(resourceId: number): Promise<void> {
  try {
    await apiClient.delete(`/saved-resources/${resourceId}`)
  } catch (error) {
    throw toApiError(error, 'This saved resource could not be removed.')
  }
}
