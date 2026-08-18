import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type {
  AdminAnalytics,
  PersonalAnalytics,
  RankedResource,
  ResourceEngagementAnalytics,
  ResourceStats,
  ResourceStatus,
} from '@/types/resource'

type ApiRankedResource = {
  id: number
  title: string
  status: ResourceStatus
  count: number
}

type ApiPersonalAnalytics = {
  saved_resources: number
  total_downloads: number
  downloads_this_month: number
  total_views: number
  views_this_month: number
}

type ApiResourceEngagement = {
  resources: ResourceStats
  total_downloads: number
  downloads_this_month: number
  total_views: number
  views_this_month: number
  top_downloaded: ApiRankedResource[]
  top_viewed: ApiRankedResource[]
}

type ApiAdminAnalytics = ApiResourceEngagement & {
  accounts: AdminAnalytics['accounts']
}

const ranked = (items: ApiRankedResource[]): RankedResource[] => items

const mapEngagement = (item: ApiResourceEngagement): ResourceEngagementAnalytics => ({
  resources: item.resources,
  totalDownloads: item.total_downloads,
  downloadsThisMonth: item.downloads_this_month,
  totalViews: item.total_views,
  viewsThisMonth: item.views_this_month,
  topDownloaded: ranked(item.top_downloaded),
  topViewed: ranked(item.top_viewed),
})

export async function getPersonalAnalytics(): Promise<PersonalAnalytics> {
  try {
    const { data } = await apiClient.get<ApiPersonalAnalytics>('/analytics/me')
    return {
      savedResources: data.saved_resources,
      totalDownloads: data.total_downloads,
      downloadsThisMonth: data.downloads_this_month,
      totalViews: data.total_views,
      viewsThisMonth: data.views_this_month,
    }
  } catch (error) {
    throw toApiError(error, 'Your engagement summary could not be loaded.')
  }
}

export async function getLecturerAnalytics(): Promise<ResourceEngagementAnalytics> {
  try {
    const { data } = await apiClient.get<ApiResourceEngagement>('/analytics/lecturer')
    return mapEngagement(data)
  } catch (error) {
    throw toApiError(error, 'Lecturer analytics could not be loaded.')
  }
}

export async function getAdminAnalytics(): Promise<AdminAnalytics> {
  try {
    const { data } = await apiClient.get<ApiAdminAnalytics>('/analytics/admin')
    return { ...mapEngagement(data), accounts: data.accounts }
  } catch (error) {
    throw toApiError(error, 'Administrator analytics could not be loaded.')
  }
}
