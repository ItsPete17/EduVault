import { Search, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AccountManageDialog } from '@/components/account-manage-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { getAdminUsers, type AccountPage, type AdminAccount } from '@/services/admin-users'
import type { UserRole } from '@/types/auth'

export function AdminUsersPage() {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<UserRole | ''>('')
  const [active, setActive] = useState('')
  const [sort, setSort] = useState<'newest' | 'name'>('newest')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<AccountPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<AdminAccount | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const query = useDebouncedValue(search)
  useEffect(() => {
    let current = true
    setLoading(true); setError(null)
    getAdminUsers({ search: query.trim() || undefined, role: role || undefined,
      isActive: active === '' ? undefined : active === 'true', sort, page, size: 12 })
      .then((result) => {
        if (!current) return
        setData(result)
        if (result.pages > 0 && page > result.pages) setPage(result.pages)
      })
      .catch((caught: Error) => { if (current) setError(caught.message) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [query, role, active, sort, page, refresh])
  const fieldClass = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-ring'
  return (
    <div className="space-y-6">
      <header><p className="text-xs font-bold uppercase tracking-widest text-primary">Administration</p><h2 className="mt-2 text-3xl font-bold tracking-tight">User Management</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Manage account access and student/lecturer roles. Administrator creation remains CLI-controlled.</p></header>
      {notice && <p role="status" className="rounded-xl bg-success-soft p-4 text-sm text-success">{notice}</p>}
      <section aria-label="User filters" className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-soft sm:grid-cols-2 xl:grid-cols-4">
        <div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true" /><Input aria-label="Search users" placeholder="Name or email" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} className="pl-9" /></div>
        <select aria-label="Filter users by role" value={role} className={fieldClass} onChange={(event) => { setRole(event.target.value as UserRole | ''); setPage(1) }}><option value="">All roles</option><option value="student">Students</option><option value="lecturer">Lecturers</option><option value="admin">Administrators</option></select>
        <select aria-label="Filter users by status" value={active} className={fieldClass} onChange={(event) => { setActive(event.target.value); setPage(1) }}><option value="">All states</option><option value="true">Active</option><option value="false">Inactive</option></select>
        <select aria-label="Sort users" value={sort} className={fieldClass} onChange={(event) => { setSort(event.target.value as typeof sort); setPage(1) }}><option value="newest">Newest first</option><option value="name">Name</option></select>
      </section>
      {error ? <div role="alert" className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}<Button variant="ghost" className="ml-3" onClick={() => setRefresh((value) => value + 1)}>Retry</Button></div> : loading ? <div aria-label="Loading users" className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div> : data?.items.length ? <>
        <p className="text-sm text-muted-foreground">{data.total} accounts</p>
        <div className="space-y-3">{data.items.map((account) => <article key={account.id} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-soft sm:flex-row sm:items-center"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><UsersRound className="size-5" aria-hidden="true" /></span><div className="min-w-0 flex-1"><h3 className="font-semibold">{account.fullName}</h3><p className="mt-1 break-all text-sm text-muted-foreground">{account.email}</p><div className="mt-3 flex flex-wrap gap-2"><Badge tone="primary">{account.role}</Badge><Badge tone={account.isActive ? 'success' : 'neutral'}>{account.isActive ? 'Active' : 'Inactive'}</Badge><Badge>{account.ownedResourceCount} resources</Badge></div></div><Button variant="secondary" onClick={() => setSelected(account)}>{account.role === 'admin' ? 'View account' : 'Manage account'}</Button></article>)}</div>
        {data.pages > 1 && <nav aria-label="User pagination" className="flex items-center justify-between"><Button disabled={page <= 1} variant="secondary" onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-muted-foreground">Page {data.page} of {data.pages}</span><Button disabled={page >= data.pages} variant="secondary" onClick={() => setPage(page + 1)}>Next</Button></nav>}
      </> : <p className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">No accounts match these filters.</p>}
      {selected && <AccountManageDialog key={selected.id} account={selected} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); setNotice('Account updated. Access changes apply on the next API request.'); setRefresh((value) => value + 1) }} />}
    </div>
  )
}
