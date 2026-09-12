import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type {
  LearningResource,
  ResourceInput,
  ResourcePage,
  ResourceQuery,
  ResourceStatus,
} from '@/types/resource'

export type ApiResource = {
  visibility?: 'public' | 'course'
  id: number
  title: string
  description: string | null
  status: ResourceStatus
  rejection_reason: string | null
  category: { id: number; name: string; slug: string }
  subject: { id: number; name: string; code: string }
  uploader: { id: number; full_name: string }
  created_at: string
  updated_at: string
}

type ApiResourcePage = {
  items: ApiResource[]
  page: number
  size: number
  total: number
  pages: number
}

export const mapResource = (item: ApiResource): LearningResource => ({
  visibility: item.visibility ?? 'public',
  id: item.id,
  title: item.title,
  description: item.description,
  status: item.status,
  rejectionReason: item.rejection_reason,
  category: item.category,
  subject: item.subject,
  uploader: { id: item.uploader.id, fullName: item.uploader.full_name },
  createdAt: item.created_at,
  updatedAt: item.updated_at,
})

function queryParams(query: ResourceQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  if (query.search) params.search = query.search
  if (query.visibility) params.visibility = query.visibility
  if (query.courseId) params.course_id = query.courseId
  if (query.categoryId) params.category_id = query.categoryId
  if (query.subjectId) params.subject_id = query.subjectId
  if (query.status) params.status = query.status
  if (query.page) params.page = query.page
  if (query.size) params.size = query.size
  if (query.sort) params.sort = query.sort
  return params
}

export async function getResources(
  query: ResourceQuery = {},
  scope: 'public' | 'mine' | 'manage' = 'public',
): Promise<ResourcePage> {
  const path = scope === 'public' ? '/resources' : `/resources/${scope}`
  try {
    const response = await apiClient.get<ApiResourcePage>(path, { params: queryParams(query) })
    return { ...response.data, items: response.data.items.map(mapResource) }
  } catch (error) {
    throw toApiError(error, 'Unable to load resources.')
  }
}

export async function getResource(id: number): Promise<LearningResource> {
  try {
    const response = await apiClient.get<ApiResource>(`/resources/${id}`)
    return mapResource(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to load this resource.')
  }
}

function inputPayload(input: ResourceInput) {
  return {
    visibility: input.visibility,
    course_ids: input.courseIds,
    title: input.title,
    description: input.description,
    category_id: input.categoryId,
    subject_id: input.subjectId,
  }
}

export async function createResource(input: ResourceInput): Promise<LearningResource> {
  try {
    const response = await apiClient.post<ApiResource>('/resources', inputPayload(input))
    return mapResource(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to create the resource.')
  }
}

export async function updateResource(id: number, input: ResourceInput): Promise<LearningResource> {
  try {
    const response = await apiClient.patch<ApiResource>(`/resources/${id}`, inputPayload(input))
    return mapResource(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to update the resource.')
  }
}

export async function archiveResource(id: number): Promise<void> {
  try {
    await apiClient.delete(`/resources/${id}`)
  } catch (error) {
    throw toApiError(error, 'Unable to archive the resource.')
  }
}

export async function recordResourceView(id: number): Promise<boolean> {
  try {
    const response = await apiClient.post<{ recorded: boolean }>(`/resources/${id}/views`)
    return response.data.recorded
  } catch (error) {
    throw toApiError(error, 'Unable to record this resource view.')
  }
}
