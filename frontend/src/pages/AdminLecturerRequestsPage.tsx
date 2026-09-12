import { LecturerRequests } from '@/components/account/lecturer-requests'
export function AdminLecturerRequestsPage() {
  return <main className="mx-auto max-w-4xl space-y-6"><header><p className="text-xs font-bold uppercase tracking-widest text-primary">Administration</p><h1 className="mt-2 text-3xl font-bold">Lecturer requests</h1><p className="mt-2 text-sm text-muted-foreground">Review applications with the same role-safety rules used by User Management.</p></header><LecturerRequests admin /></main>
}
