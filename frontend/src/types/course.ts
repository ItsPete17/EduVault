import type { SubjectSummary } from '@/types/resource'

export type Page<T> = { items: T[]; page: number; size: number; total: number; pages: number }
export type EnrollmentMode = 'open_with_code' | 'approval_required' | 'closed'
export type Term = { id: number; name: string; code: string; startDate: string; endDate: string; isActive: boolean }
export type Course = {
  id: number; code: string; section: string; title: string; description: string | null
  status: 'active' | 'archived'; enrollmentMode: EnrollmentMode; term: Term; subject: SubjectSummary
  instructors: { id: number; fullName: string; isActive?: boolean }[]; enrollmentStatus: 'pending' | 'active' | 'removed' | null
  canManage: boolean; joinCode: string | null; activeStudentCount: number; resourceCount: number
  pendingEnrollmentCount: number; unresolvedQuestionCount: number
  recentViews?: number; recentDownloads?: number
}
export type Enrollment = { id: number; userId: number; fullName: string; email: string; status: 'pending' | 'active' | 'removed'; createdAt: string; updatedAt: string }
export type Schedule = { id: number; courseId: number; dayOfWeek: number; startTime: string; endTime: string; location: string; effectiveStartDate: string; effectiveEndDate: string; isActive: boolean }
export type ClassSession = { scheduleId: number; courseId: number; courseTitle: string; date: string; startsAt: string; endsAt: string; timezone: string; location: string; status: 'scheduled' | 'changed' | 'cancelled'; note: string | null }
export type PostAuthor = { id: number; fullName: string; role: string }
export type Announcement = { id: number; courseId: number; title: string; body: string; isPinned: boolean; author: PostAuthor; createdAt: string; updatedAt: string }
export type Question = { id: number; resourceId: number; courseId: number | null; title: string; body: string; status: 'open' | 'resolved'; isPinned: boolean; isHidden: boolean; author: PostAuthor; replyCount: number; canModerate: boolean; canEdit: boolean; createdAt: string; updatedAt: string }
export type Reply = { id: number; questionId: number; body: string; isHidden: boolean; author: PostAuthor; canEdit: boolean; createdAt: string; updatedAt: string }
export type Notification = { id: number; type: string; title: string; message: string; targetUrl: string | null; available: boolean; readAt: string | null; createdAt: string }
export type CourseResourceEngagement = { resourceId: number; title: string; activeStudents: number; totalViews: number; uniqueStudentViewers: number; notViewed: number; totalDownloads: number; uniqueStudentDownloaders: number; notDownloaded: number }
export type StudentEngagement = { userId: number; fullName: string; email: string; viewCount: number; downloadCount: number; lastViewedAt: string | null; lastDownloadedAt: string | null }
export type CourseMetrics = { videoStartedStudents?: number; videoCompletedStudents?: number; activeStudents: number; resourceCount: number; totalViews: number; uniqueStudentViewers: number; totalDownloads: number; uniqueStudentDownloaders: number; viewsThisMonth: number; downloadsThisMonth: number; unresolvedQuestionCount: number; announcementCount: number; denominator: string; activityScope: string; topViews: { resourceId: number; title: string; count: number }[]; topDownloads: { resourceId: number; title: string; count: number }[] }
export type CourseSummary = { activeCourses: number; activeStudents: number; pendingEnrollments: number; unresolvedQuestions: number; activeTerms?: number; coursesByTerm?: { id: number; name: string; count: number }[] }
