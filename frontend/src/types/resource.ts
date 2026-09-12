export type ResourceStatus = 'pending' | 'approved' | 'rejected' | 'archived'
export type ResourceSort = 'newest' | 'oldest' | 'title_asc' | 'title_desc'
export type ReviewDecision = 'approved' | 'rejected'
export type DownloadHistorySort = 'newest' | 'oldest'
export type EngagementSort = 'newest' | 'oldest'

export type Category = {
  id: number
  name: string
  slug: string
  description: string | null
  createdAt: string
}

export type Subject = {
  id: number
  name: string
  code: string
  description: string | null
  createdAt: string
}

export type CatalogSummary = Pick<Category, 'id' | 'name' | 'slug'>
export type SubjectSummary = Pick<Subject, 'id' | 'name' | 'code'>

export type LearningResource = {
  visibility?: 'public' | 'course'
  id: number
  title: string
  description: string | null
  status: ResourceStatus
  rejectionReason: string | null
  category: CatalogSummary
  subject: SubjectSummary
  uploader: {
    id: number
    fullName: string
  }
  createdAt: string
  updatedAt: string
}

export type ResourcePage = {
  items: LearningResource[]
  page: number
  size: number
  total: number
  pages: number
}

export type ResourceQuery = {
  visibility?: 'public' | 'course'
  courseId?: number
  search?: string
  categoryId?: number
  subjectId?: number
  status?: ResourceStatus
  page?: number
  size?: number
  sort?: ResourceSort
}

export type ResourceInput = {
  visibility?: 'public' | 'course'
  courseIds?: number[]
  title: string
  description: string | null
  categoryId: number
  subjectId: number
}

export type ResourceFile = {
  id: number
  originalFilename: string
  mimeType: string
  extension: string
  fileSize: number
  createdAt: string
}

export type ResourceFilePolicy = {
  allowedExtensions: string[]
  maxUploadSizeBytes: number
  maxUploadSizeMb: number
}

export type ResourceReview = {
  id: number
  decision: ReviewDecision
  reason: string | null
  reviewer: {
    id: number
    fullName: string
  }
  createdAt: string
}

export type ReviewQueueItem = LearningResource & {
  attachmentCount: number
}

export type ReviewQueuePage = {
  items: ReviewQueueItem[]
  page: number
  size: number
  total: number
  pages: number
}

export type ReviewQueueQuery = Omit<ResourceQuery, 'status'> & {
  uploaderId?: number
}

export type ResourceStats = {
  pending: number
  approved: number
  rejected: number
  archived: number
  total: number
}

export type DownloadHistoryItem = {
  id: number
  downloadedAt: string
  available: boolean
  snapshot: {
    resourceTitle: string
    categoryName: string | null
    subjectName: string | null
    subjectCode: string | null
    originalFilename: string | null
    extension: string | null
    fileSize: number | null
  } | null
  resource: {
    id: number
    title: string
    status: ResourceStatus
    category: CatalogSummary
    subject: SubjectSummary
  } | null
  file: Pick<ResourceFile, 'id' | 'originalFilename' | 'extension' | 'fileSize'> | null
}

export type DownloadHistoryPage = {
  items: DownloadHistoryItem[]
  page: number
  size: number
  total: number
  pages: number
}

export type DownloadHistoryQuery = {
  search?: string
  page?: number
  size?: number
  sort?: DownloadHistorySort
}

export type SavedResourceItem = {
  id: number
  savedAt: string
  resource: LearningResource
}

export type SavedResourcePage = {
  items: SavedResourceItem[]
  page: number
  size: number
  total: number
  pages: number
}

export type EngagementQuery = {
  search?: string
  page?: number
  size?: number
  sort?: EngagementSort
}

export type ViewHistoryItem = {
  id: number
  viewedAt: string
  available: boolean
  resource: LearningResource | null
}

export type ViewHistoryPage = {
  items: ViewHistoryItem[]
  page: number
  size: number
  total: number
  pages: number
}

export type RankedResource = {
  id: number
  title: string
  status: ResourceStatus
  count: number
}

export type PersonalAnalytics = {
  savedResources: number
  totalDownloads: number
  downloadsThisMonth: number
  totalViews: number
  viewsThisMonth: number
}

export type ResourceEngagementAnalytics = {
  resources: ResourceStats
  totalDownloads: number
  downloadsThisMonth: number
  totalViews: number
  viewsThisMonth: number
  topDownloaded: RankedResource[]
  topViewed: RankedResource[]
}

export type AdminAnalytics = ResourceEngagementAnalytics & {
  accounts: {
    student: number
    lecturer: number
    admin: number
    total: number
  }
}
