import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AuthContext } from '@/features/auth/auth-context'
import { RoleRoute } from '@/features/auth/auth-route'
import { ClassesPage } from '@/pages/ClassesPage'
import { JoinClassPage } from '@/pages/JoinClassPage'
import { CourseDetailPage } from '@/pages/CourseDetailPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { CourseRoster } from '@/components/courses/course-roster'
import { ResourceAudience } from '@/components/courses/resource-audience'
import { CourseAnnouncements } from '@/components/courses/course-announcements'
import { CourseQuestions, ResourceDiscussion } from '@/components/courses/course-questions'
import { CourseAnalytics, NamedEngagement } from '@/components/courses/course-analytics'
import { CourseSettings } from '@/components/courses/course-settings'
import { SessionList } from '@/components/courses/course-schedule'
import { ResourceCard } from '@/components/resource-card'
import { courseApi } from '@/services/courses'
import type { Course, CourseResourceEngagement, Page, Question } from '@/types/course'
import type { UserRole } from '@/types/auth'
import { account, auth, resource } from './fixtures'

vi.mock('@/services/courses', async (original) => ({ ...await original<typeof import('@/services/courses')>(), courseApi: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, page: 1, pages: items.length ? 1 : 0, size: 20 })
const course: Course = { id: 1, code: 'DB101', section: 'A1', title: 'Databases — A1', description: 'Relational design', status: 'active', enrollmentMode: 'approval_required', term: { id: 1, name: 'Fall 2026', code: 'F26', startDate: '2026-09-01', endDate: '2026-12-31', isActive: true }, subject: resource.subject, instructors: [{ id: 2, fullName: 'Taylor Lecturer' }], enrollmentStatus: 'active', canManage: false, joinCode: null, activeStudentCount: 2, resourceCount: 1, pendingEnrollmentCount: 1, unresolvedQuestionCount: 1 }
const question: Question = { id: 1, resourceId: 1, courseId: 1, title: 'Why third normal form?', body: 'Explain the transitive dependency.', status: 'open', isPinned: false, isHidden: false, author: { id: 1, fullName: 'Taylor Student', role: 'student' }, replyCount: 1, canModerate: false, canEdit: true, createdAt: account.createdAt, updatedAt: account.updatedAt }
const engagement: CourseResourceEngagement = { resourceId: 1, title: 'Database Notes', activeStudents: 2, totalViews: 7, uniqueStudentViewers: 1, notViewed: 1, totalDownloads: 4, uniqueStudentDownloaders: 1, notDownloaded: 1 }
let currentCourse: Course
let currentQuestion: Question
let noticeRead: boolean
beforeEach(() => {
  vi.resetAllMocks(); currentCourse = { ...course }; currentQuestion = { ...question }; noticeRead = false
  vi.mocked(courseApi.get).mockImplementation(async (path) => {
    const url = new URL(path, 'http://test'); const route = url.pathname
    const result = route === '/courses' ? page([currentCourse])
      : route === '/academic-terms' ? page([course.term])
      : route === '/courses/1' ? currentCourse
      : route === '/courses/1/schedule' || route === '/courses/1/schedules' || route === '/courses/upcoming' ? []
      : route === '/courses/1/students' ? page([{ id: 1, userId: 3, fullName: 'Pending Student', email: 'pending@example.edu', status: 'pending', createdAt: account.createdAt, updatedAt: account.updatedAt }])
      : route === '/courses/1/announcements' ? page([{ id: 1, courseId: 1, title: 'Reading for Monday', body: 'Review the normalization notes.', isPinned: true, author: question.author, createdAt: account.createdAt, updatedAt: account.updatedAt }])
      : route.endsWith('/questions') ? page([currentQuestion])
      : route === '/questions/1/replies' ? page([{ id: 1, questionId: 1, body: 'Look for a transitive dependency.', isHidden: false, author: { id: 2, fullName: 'Taylor Lecturer', role: 'lecturer' }, canEdit: false, createdAt: account.createdAt, updatedAt: account.updatedAt }])
      : route === '/courses/1/analytics' ? { activeStudents: 2, totalViews: 7, uniqueStudentViewers: 1, totalDownloads: 4, uniqueStudentDownloaders: 1, viewsThisMonth: 7, downloadsThisMonth: 4, unresolvedQuestionCount: 1, denominator: 'Current active Student enrollments', activityScope: 'Current approved class resources', topViews: [{ resourceId: 1, title: 'Most read notes', count: 7 }], topDownloads: [] }
      : route === '/courses/1/analytics/resources' ? page([engagement])
      : route.endsWith('/engagement') ? page([{ userId: 3, fullName: 'Student without views', email: 'unseen@example.edu', viewCount: 0, downloadCount: 0, lastViewedAt: null, lastDownloadedAt: null }])
      : route === '/notifications' ? page([{ id: 1, type: 'announcement', title: 'New class announcement', message: 'Your instructor published an update.', available: false, targetUrl: null, readAt: noticeRead ? account.createdAt : null, createdAt: account.createdAt }])
      : page([])
    return result as never
  })
  vi.mocked(courseApi.post).mockResolvedValue(undefined)
  vi.mocked(courseApi.patch).mockResolvedValue(undefined)
})
function show(children: ReactNode, role: UserRole = 'student', path = '/') {
  return render(<AuthContext.Provider value={auth({ user: { ...account, role } })}><MemoryRouter initialEntries={[path]}>{children}</MemoryRouter></AuthContext.Provider>)
}

test('student My Classes lists term and instructors without management metrics', async () => {
  show(<ClassesPage />)
  expect(await screen.findByText(course.title)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Join class' })).toBeInTheDocument()
  expect(screen.queryByText('2 students')).not.toBeInTheDocument()
  expect(screen.getByText('Taylor Lecturer')).toBeInTheDocument()
})
test('lecturer My Classes surfaces pending requests and unresolved questions', async () => {
  currentCourse = { ...course, canManage: true, joinCode: 'AABBCCDDEEFF' }
  show(<ClassesPage />, 'lecturer')
  expect(await screen.findByText('1 pending')).toBeInTheDocument()
  expect(screen.getByText('1 unresolved')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Create class' })).toBeInTheDocument()
})
test('pending enrollment never offers a class-content link', async () => {
  currentCourse = { ...course, enrollmentStatus: 'pending', resourceCount: 0 }
  show(<ClassesPage />)
  expect(await screen.findByText(/Awaiting instructor approval/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Open class' })).not.toBeInTheDocument()
})
test('join form submits code and shows pending confirmation', async () => {
  vi.mocked(courseApi.post).mockResolvedValueOnce({ courseId: 1, status: 'pending' })
  show(<JoinClassPage />)
  await userEvent.type(screen.getByLabelText('Join code'), 'aabbccddeeff')
  await userEvent.click(screen.getByRole('button', { name: 'Join class' }))
  expect(await screen.findByText('Your request is pending instructor approval.')).toBeInTheDocument()
  expect(courseApi.post).toHaveBeenCalledWith('/courses/join', { joinCode: 'aabbccddeeff' })
})
test('join form retains input after a controlled invalid-code response', async () => {
  vi.mocked(courseApi.post).mockRejectedValueOnce(new Error('Enrollment unavailable'))
  show(<JoinClassPage />)
  await userEvent.type(screen.getByLabelText('Join code'), 'badbadbadbad')
  await userEvent.click(screen.getByRole('button', { name: 'Join class' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Enrollment unavailable')
  expect(screen.getByLabelText('Join code')).toHaveValue('badbadbadbad')
})
test.each(['student', 'lecturer'] as const)('admin course route denies %s', (role) => {
  show(<Routes><Route element={<RoleRoute allowedRoles={['admin']} />}><Route path="/admin/courses" element={<ClassesPage />} /></Route><Route path="/access-denied" element={<p>Class administration denied</p>} /></Routes>, role, '/admin/courses')
  expect(screen.getByText('Class administration denied')).toBeInTheDocument()
  expect(courseApi.get).not.toHaveBeenCalled()
})
test('roster approval uses the selected class and student', async () => {
  show(<CourseRoster course={{ ...course, canManage: true }} onChanged={vi.fn()} />, 'lecturer')
  await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
  await waitFor(() => expect(courseApi.patch).toHaveBeenCalledWith('/courses/1/students/3', { status: 'active' }))
})
test('student cannot fetch the administrative roster component', () => {
  show(<CourseRoster course={course} onChanged={vi.fn()} />)
  expect(screen.getByText(/Student rosters are available only/)).toBeInTheDocument()
  expect(courseApi.get).not.toHaveBeenCalled()
})
test('audience selector describes re-review and switches to course-only', async () => {
  const change = vi.fn(); show(<ResourceAudience visibility="public" courseIds={[]} onChange={change} />, 'lecturer')
  await userEvent.selectOptions(screen.getByLabelText('Visibility'), 'course')
  expect(change).toHaveBeenCalledWith('course', [])
  expect(screen.getByText(/Changing visibility or class assignments requires a new review/)).toBeInTheDocument()
})
test('resource card labels course-only and retains class discussion context', () => {
  show(<ResourceCard resource={{ ...resource, visibility: 'course' }} courseId={1} />)
  expect(screen.getByText('Course-only')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /View/ })).toHaveAttribute('href', '/resources/1?courseId=1')
})
test('removed member gets a safe unavailable class state', async () => {
  vi.mocked(courseApi.get).mockRejectedValueOnce(new Error('Class not found'))
  show(<Routes><Route path="/classes/:courseId" element={<CourseDetailPage />} /></Routes>, 'student', '/classes/1')
  expect(await screen.findByText('Class not available')).toBeInTheDocument()
  expect(screen.queryByText(course.title)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Students' })).not.toBeInTheDocument()
})
test('student class detail ignores a forged management tab', async () => {
  show(<Routes><Route path="/classes/:courseId" element={<CourseDetailPage />} /></Routes>, 'student', '/classes/1?tab=analytics')
  await screen.findByText(course.title)
  expect(screen.queryByRole('button', { name: 'Analytics' })).not.toBeInTheDocument()
  expect(vi.mocked(courseApi.get).mock.calls.some(([path]) => path.includes('/analytics'))).toBe(false)
})
test('schedule shows cancellation, changed room and institutional timezone', () => {
  show(<SessionList sessions={[{ scheduleId: 1, courseId: 1, courseTitle: course.title, date: '2026-09-14', startsAt: '2026-09-14T08:00:00+07:00', endsAt: '2026-09-14T10:00:00+07:00', timezone: 'Asia/Ho_Chi_Minh', location: 'B105', status: 'cancelled', note: 'Campus closed' }]} />)
  expect(screen.getByText('cancelled')).toBeInTheDocument()
  expect(screen.getByText('B105 · Asia/Ho_Chi_Minh')).toBeInTheDocument()
  expect(screen.getByText('Campus closed')).toBeInTheDocument()
})
test('student reads announcements without publish controls', async () => {
  show(<CourseAnnouncements course={course} />)
  expect(await screen.findByText('Reading for Monday')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'New announcement' })).not.toBeInTheDocument()
})
test('question form and replies use class context', async () => {
  show(<CourseQuestions courseId={1} resourceId={1} />)
  await userEvent.click(await screen.findByRole('button', { name: question.title }))
  expect(await screen.findByText('Look for a transitive dependency.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Ask a question' }))
  await userEvent.type(screen.getByLabelText('Question title'), 'A new question')
  await userEvent.type(screen.getByLabelText('What would you like explained?'), 'Explain functional dependencies.')
  await userEvent.click(screen.getByRole('button', { name: 'Post question' }))
  await waitFor(() => expect(courseApi.post).toHaveBeenCalledWith('/resources/1/questions', { courseId: 1, title: 'A new question', body: 'Explain functional dependencies.' }))
})
test('resolved question presents status without student moderation', async () => {
  currentQuestion = { ...question, status: 'resolved', canEdit: false }
  show(<CourseQuestions courseId={1} resourceId={1} />)
  await userEvent.click(await screen.findByRole('button', { name: question.title }))
  expect(screen.getByText('Resolved', { selector: 'span' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reopen question' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit question' })).not.toBeInTheDocument()
})
test('unknown class context never requests another class discussion', async () => {
  show(<ResourceDiscussion resource={{ ...resource, visibility: 'course' }} />, 'student', '/resources/1?courseId=999')
  expect(await screen.findByText(/Select a class you currently belong to/)).toBeInTheDocument()
  expect(vi.mocked(courseApi.get).mock.calls.some(([path]) => path.includes('/questions'))).toBe(false)
})
test('notification marks read and leaves revoked targets unlinked', async () => {
  vi.mocked(courseApi.patch).mockImplementationOnce(async () => { noticeRead = true; return undefined as never })
  show(<NotificationsPage />)
  expect(await screen.findByText('Unread')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Mark read' }))
  await waitFor(() => expect(screen.queryByText('Unread')).not.toBeInTheDocument())
  expect(courseApi.patch).toHaveBeenCalledWith('/notifications/1/read')
})
test('course analytics separates total events from unique students', async () => {
  show(<CourseAnalytics course={{ ...course, canManage: true }} />, 'lecturer')
  expect(await screen.findByText('Unique student viewers')).toBeInTheDocument()
  expect(screen.getByText('Total views')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Most read notes' })).toHaveAttribute('href', '/resources/1?courseId=1')
  expect(screen.getByText('7 events')).toBeInTheDocument()
  expect(screen.getByText('No recorded activity yet.')).toBeInTheDocument()
  expect(await screen.findByText('Total views: 7')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'View student engagement' }))
  expect(await screen.findByText('Student without views')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Engagement status'), 'not_viewed')
  await waitFor(() => expect(vi.mocked(courseApi.get).mock.calls.some(([path]) => path.includes('status=not_viewed'))).toBe(true))
})
test('named engagement never fetches or renders for a student', () => {
  show(<NamedEngagement course={course} resource={engagement} />)
  expect(courseApi.get).not.toHaveBeenCalled()
  expect(screen.queryByText(/Student engagement/)).not.toBeInTheDocument()
})

test('admin can remove an instructor whose account is inactive', async () => {
  show(<CourseSettings course={{ ...course, canManage: true, instructors: [{ id: 2, fullName: 'Inactive Lecturer', isActive: false }] }} onChanged={vi.fn()} />, 'admin')
  expect(screen.getByText('Inactive account')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Remove instructor' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(courseApi.delete).toHaveBeenCalledWith('/courses/1/instructors/2'))
})
