import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { AccountField, AccountNotice, AccountPanel } from './account-ui'
import { accountApi, accountError, type AccountPage, type LecturerRequest } from '@/features/account/account-service'

export function LecturerRequests({ admin = false, canApply = false }: { admin?: boolean; canApply?: boolean }) {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState(admin ? 'pending' : '')
  const [data, setData] = useState<AccountPage<LecturerRequest> | null>(null)
  const [reason, setReason] = useState('')
  const [department, setDepartment] = useState('')
  const [staff, setStaff] = useState('')
  const [review, setReview] = useState<LecturerRequest | null>(null)
  const [feedback, setFeedback] = useState('')
  const [decision, setDecision] = useState('approved')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const path = admin ? '/admin/lecturer-requests' : '/account/lecturer-requests'
  const load = useCallback(async () => {
    try { setData(await accountApi<AccountPage<LecturerRequest>>('GET', path + '?page=' + page + '&size=10' + (status ? '&status=' + status : ''))) }
    catch (err) { setError(accountError(err)) }
  }, [path, page, status])
  useEffect(() => { void load() }, [load])
  const mutate = async (url: string, body?: unknown) => {
    setBusy(true); setError(''); setNotice('')
    try {
      await accountApi('POST', url, body); setReview(null); setReason(''); setDepartment(''); setStaff('')
      setNotice('Request updated. Your history is retained.'); await load()
    } catch (err) { setError(accountError(err)) } finally { setBusy(false) }
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void mutate(path, { reason, department: department || null, staff_identifier: staff || null }) }
  return <div className="space-y-6"><AccountNotice message={error} error /><AccountNotice message={notice} />
    {!admin && canApply && <AccountPanel title="Request lecturer access"><p className="text-sm text-muted-foreground">An administrator reviews your request. Approval changes your global role only, not course instructor assignments. Active or pending student enrollments must first be resolved.</p><form onSubmit={submit} className="space-y-4"><label className="block space-y-2 text-sm font-medium"><span>Reason for your request</span><textarea required minLength={20} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-28 w-full rounded-lg border border-input bg-background p-3" /></label><AccountField label="Department (optional)" maxLength={120} value={department} onChange={(e) => setDepartment(e.target.value)} /><AccountField label="Staff identifier (optional)" maxLength={80} value={staff} onChange={(e) => setStaff(e.target.value)} /><Button type="submit" disabled={busy || Boolean(data?.items.some((r) => r.status === 'pending'))}>Submit lecturer request</Button></form></AccountPanel>}
    <AccountPanel title={admin ? 'Lecturer access requests' : 'Your request history'}>
      {admin && <label className="block space-y-2 text-sm"><span>Request status</span><select className="ml-3 rounded-lg border border-input bg-card p-2" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="">All requests</option>{['pending', 'approved', 'rejected', 'cancelled'].map((s) => <option key={s}>{s}</option>)}</select></label>}
      {!data ? <p role="status">Loading requests…</p> : !data.items.length ? <p className="text-sm text-muted-foreground">No requests yet.</p> : <ul className="space-y-4">{data.items.map((row) => <li key={row.id} className="space-y-2 rounded-xl border border-border p-4">{admin && <p className="break-words font-semibold">{row.full_name} · {row.email}</p>}<p className="text-xs font-semibold uppercase tracking-wide text-primary">{row.status} · {new Date(row.created_at).toLocaleDateString()}</p><p className="whitespace-pre-wrap break-words text-sm">{row.reason}</p>{row.department && <p className="text-sm text-muted-foreground">Department: {row.department}</p>}{row.staff_identifier && <p className="text-sm text-muted-foreground">Staff identifier: {row.staff_identifier}</p>}{row.review_reason && <p className="rounded-lg bg-muted p-3 text-sm">Review feedback: {row.review_reason}</p>}{row.status === 'pending' && (admin ? <Button disabled={busy} variant="secondary" onClick={() => { setReview(row); setFeedback(''); setDecision('approved') }}>Review request</Button> : <Button disabled={busy} variant="outline" onClick={() => void mutate(path + '/' + row.id + '/cancel')}>Cancel request</Button>)}</li>)}</ul>}
      {data && data.pages > 1 && <nav aria-label="Request pagination" className="flex items-center justify-between"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm">Page {page} of {data.pages}</span><Button variant="outline" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</Button></nav>}
      {review && <form aria-label="Review lecturer request" className="space-y-4 rounded-xl border border-border bg-muted p-4" onSubmit={(e) => { e.preventDefault(); void mutate(path + '/' + review.id + '/review', { decision, ...(feedback ? { reason: feedback } : {}) }) }}><h3 className="font-semibold">Review {review.full_name}</h3><label className="block">Decision<select className="ml-3 rounded-lg border border-input bg-card p-2" value={decision} onChange={(e) => setDecision(e.target.value)}><option value="approved">Approve lecturer access</option><option value="rejected">Reject request</option></select></label><AccountField label="Review feedback" required={decision === 'rejected'} minLength={10} maxLength={1000} value={feedback} onChange={(e) => setFeedback(e.target.value)} /><p className="text-sm text-muted-foreground">This decision is final for this request. Approval does not assign courses.</p><div className="flex gap-3"><Button type="submit" disabled={busy}>Confirm decision</Button><Button variant="ghost" onClick={() => setReview(null)} type="button" disabled={busy}>Cancel review</Button></div></form>}
    </AccountPanel>
  </div>
}
