import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type {
  ResourceReview,
  ResourceStats,
  ReviewDecision,
  ReviewQueuePage,
  ReviewQueueQuery,
  ReviewQueueItem,
  ResourceStatus,
} from '@/types/resource'

type ApiReview = {
  id: number
  decision: ReviewDecision
  reason: string | null
  reviewer: { id: number; full_name: string }
  created_at: string
}

type ApiQueueItem = {
  id: number
  title: string
  description: string | null
  status: ResourceStatus
  category: { id: number; name: string; slug: string }
  subject: { id: number; name: string; code: string }
  uploader: { id: number; full_name: string }
  attachment_count: number
  created_at: string
  updated_at: string
}

type ApiQueuePage = {
  items: ApiQueueItem[]
  page: number
  size: number
  total: number
  pages: number
}

type ApiStats = {
  pending: number
  approved: number
  rejected: number
  archived: number
  total: number
}

const mapReview = (review: ApiReview): ResourceReview => ({
  id: review.id,
  decision: review.decision,
  reason: review.reason,
  reviewer: { id: review.reviewer.id, fullName: review.reviewer.full_name },
  createdAt: review.created_at,
})

const mapQueueItem = (item: ApiQueueItem): ReviewQueueItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  status: item.status,
  rejectionReason: null,
  category: item.category,
  subject: item.subject,
  uploader: { id: item.uploader.id, fullName: item.uploader.full_name },
  attachmentCount: item.attachment_count,
  createdAt: item.created_at,
  updatedAt: item.updated_at,
})

function queueParams(query: ReviewQueueQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  if (query.search) params.search = query.search
  if (query.categoryId) params.category_id = query.categoryId
  if (query.subjectId) params.subject_id = query.subjectId
  if (query.uploaderId) params.uploader_id = query.uploaderId
  if (query.page) params.page = query.page
  if (query.size) params.size = query.size
  if (query.sort) params.sort = query.sort
  return params
}

export async function getReviewQueue(query: ReviewQueueQuery = {}): Promise<ReviewQueuePage> {
  try {
    const response = await apiClient.get<ApiQueuePage>('/resources/review-queue', {
      params: queueParams(query),
    })
    return { ...response.data, items: response.data.items.map(mapQueueItem) }
  } catch (error) {
    throw toApiError(error, 'Unable to load the review queue.')
  }
}

export async function getResourceReviews(resourceId: number): Promise<ResourceReview[]> {
  try {
    const response = await apiClient.get<ApiReview[]>(`/resources/${resourceId}/reviews`)
    return response.data.map(mapReview)
  } catch (error) {
    throw toApiError(error, 'Unable to load the review history.')
  }
}

export async function reviewResource(
  resourceId: number,
  decision: ReviewDecision,
  reason?: string,
): Promise<ResourceReview> {
  try {
    const response = await apiClient.post<ApiReview>(`/resources/${resourceId}/review`, {
      decision,
      ...(reason === undefined ? {} : { reason }),
    })
    return mapReview(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to save this review decision.')
  }
}

export async function getResourceStats(): Promise<ResourceStats> {
  try {
    const response = await apiClient.get<ApiStats>('/resources/stats')
    return response.data
  } catch (error) {
    throw toApiError(error, 'Unable to load resource statistics.')
  }
}
