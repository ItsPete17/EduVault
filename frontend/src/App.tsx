import { LoaderCircle } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'

import { GuestRoute, ProtectedRoute, RoleRoute } from '@/features/auth/auth-route'
import { AppLayout } from '@/layouts/AppLayout'
const AssistantPage = lazy(() => import('@/pages/AssistantPage').then((module) => ({ default: module.AssistantPage })))

const AdminCatalogPage = lazy(() => import('@/pages/AdminCatalogPage').then((module) => ({ default: module.AdminCatalogPage })))
const AccountSettingsPage = lazy(() => import('@/pages/AccountSettingsPage').then((module) => ({ default: module.AccountSettingsPage })))
const AccountRecoveryPage = lazy(() => import('@/pages/AccountRecoveryPage').then((module) => ({ default: module.AccountRecoveryPage })))
const GoogleCallbackPage = lazy(() => import('@/pages/GoogleCallbackPage').then((module) => ({ default: module.GoogleCallbackPage })))
const AdminLecturerRequestsPage = lazy(() => import('@/pages/AdminLecturerRequestsPage').then((module) => ({ default: module.AdminLecturerRequestsPage })))
const ClassesPage = lazy(() => import('@/pages/ClassesPage').then((module) => ({ default: module.ClassesPage })))
const CourseDetailPage = lazy(() => import('@/pages/CourseDetailPage').then((module) => ({ default: module.CourseDetailPage })))
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then((module) => ({ default: module.NotificationsPage })))
const JoinClassPage = lazy(() => import('@/pages/JoinClassPage').then((module) => ({ default: module.JoinClassPage })))
const AdminTermsPage = lazy(() => import('@/pages/AdminTermsPage').then((module) => ({ default: module.AdminTermsPage })))
const AdminUsersPage = lazy(() => import('@/pages/AdminUsersPage').then((module) => ({ default: module.AdminUsersPage })))
const AccessDeniedPage = lazy(() => import('@/pages/AccessDeniedPage').then((module) => ({ default: module.AccessDeniedPage })))
const AdminReviewDetailPage = lazy(() => import('@/pages/AdminReviewDetailPage').then((module) => ({ default: module.AdminReviewDetailPage })))
const AdminReviewQueuePage = lazy(() => import('@/pages/AdminReviewQueuePage').then((module) => ({ default: module.AdminReviewQueuePage })))
const CreateResourcePage = lazy(() => import('@/pages/CreateResourcePage').then((module) => ({ default: module.CreateResourcePage })))
const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const DownloadHistoryPage = lazy(() => import('@/pages/DownloadHistoryPage').then((module) => ({ default: module.DownloadHistoryPage })))
const EditResourcePage = lazy(() => import('@/pages/EditResourcePage').then((module) => ({ default: module.EditResourcePage })))
const LandingPage = lazy(() => import('@/pages/LandingPage').then((module) => ({ default: module.LandingPage })))
const LibraryPage = lazy(() => import('@/pages/LibraryPage').then((module) => ({ default: module.LibraryPage })))
const LoginPage = lazy(() => import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })))
const MyResourcesPage = lazy(() => import('@/pages/MyResourcesPage').then((module) => ({ default: module.MyResourcesPage })))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })))
const RegisterPage = lazy(() => import('@/pages/RegisterPage').then((module) => ({ default: module.RegisterPage })))
const ResourceDetailPage = lazy(() => import('@/pages/ResourceDetailPage').then((module) => ({ default: module.ResourceDetailPage })))
const SavedResourcesPage = lazy(() => import('@/pages/SavedResourcesPage').then((module) => ({ default: module.SavedResourcesPage })))

function RouteLoader() {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center" role="status">
      <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary"><LoaderCircle className="size-5 animate-spin" aria-hidden="true" /></span>
      <p className="text-sm font-semibold text-foreground">Opening your workspace…</p>
      <p className="text-xs text-muted-foreground">Loading only the page you requested.</p>
    </div>
  )
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoader />}><Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/forgot-password" element={<AccountRecoveryPage key="forgot" mode="forgot" />} />
      <Route path="/reset-password" element={<AccountRecoveryPage key="reset" mode="reset" />} />
      <Route path="/verify-email" element={<AccountRecoveryPage key="verify" mode="verify" />} />
      <Route path="/resend-verification" element={<AccountRecoveryPage key="resend" mode="resend" />} />
      <Route path="/auth/callback" element={<GoogleCallbackPage />} />
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<AppLayout />}>
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/resources/:resourceId" element={<ResourceDetailPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/settings" element={<AccountSettingsPage />} />
          <Route path="/classes" element={<ClassesPage />} />
          <Route path="/classes/:courseId" element={<CourseDetailPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route element={<RoleRoute allowedRoles={['student']} />}>
            <Route path="/classes/join" element={<JoinClassPage />} />
          </Route>
          <Route path="/access-denied" element={<AccessDeniedPage />} />
          <Route path="/download-history" element={<DownloadHistoryPage />} />
          <Route path="/saved-resources" element={<SavedResourcesPage />} />
          <Route element={<RoleRoute allowedRoles={['lecturer']} />}>
            <Route path="/my-resources" element={<MyResourcesPage />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={['lecturer', 'admin']} />}>
            <Route path="/resources/new" element={<CreateResourcePage />} />
            <Route path="/resources/:resourceId/edit" element={<EditResourcePage />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/admin/catalog" element={<AdminCatalogPage />} />
            <Route path="/admin/courses" element={<ClassesPage />} />
            <Route path="/admin/terms" element={<AdminTermsPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/lecturer-requests" element={<AdminLecturerRequestsPage />} />
            <Route path="/admin/reviews" element={<AdminReviewQueuePage />} />
            <Route path="/admin/reviews/:resourceId" element={<AdminReviewDetailPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes></Suspense>
  )
}
