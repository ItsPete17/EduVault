import { Route, Routes } from 'react-router-dom'

import { GuestRoute, ProtectedRoute, RoleRoute } from '@/features/auth/auth-route'
import { AdminCatalogPage } from '@/pages/AdminCatalogPage'
import { AdminReviewDetailPage } from '@/pages/AdminReviewDetailPage'
import { AdminReviewQueuePage } from '@/pages/AdminReviewQueuePage'
import { CreateResourcePage } from '@/pages/CreateResourcePage'
import { AppLayout } from '@/layouts/AppLayout'
import { DashboardPage } from '@/pages/DashboardPage'
import { DownloadHistoryPage } from '@/pages/DownloadHistoryPage'
import { LandingPage } from '@/pages/LandingPage'
import { LibraryPage } from '@/pages/LibraryPage'
import { LoginPage } from '@/pages/LoginPage'
import { EditResourcePage } from '@/pages/EditResourcePage'
import { MyResourcesPage } from '@/pages/MyResourcesPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ResourceDetailPage } from '@/pages/ResourceDetailPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<AppLayout />}>
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/resources/:resourceId" element={<ResourceDetailPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/download-history" element={<DownloadHistoryPage />} />
          <Route element={<RoleRoute allowedRoles={['lecturer']} />}>
            <Route path="/my-resources" element={<MyResourcesPage />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={['lecturer', 'admin']} />}>
            <Route path="/resources/new" element={<CreateResourcePage />} />
            <Route path="/resources/:resourceId/edit" element={<EditResourcePage />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/admin/catalog" element={<AdminCatalogPage />} />
            <Route path="/admin/reviews" element={<AdminReviewQueuePage />} />
            <Route path="/admin/reviews/:resourceId" element={<AdminReviewDetailPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
