import {
  AlertCircle,
  ArrowLeft,
  BookOpenText,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FolderOpen,
  GraduationCap,
  LoaderCircle,
  Paperclip,
  UserRound,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AttachmentManager } from '@/components/attachment-manager'
import { ReviewHistory } from '@/components/review-history'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/services/api-error'
import { getResourceFiles } from '@/services/resource-files'
import { getResource } from '@/services/resources'
import { reviewResource } from '@/services/reviews'
import type { LearningResource } from '@/types/resource'

const formatDateTime = (value: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))

export function AdminReviewDetailPage() {
  const { resourceId } = useParams()
  const navigate = useNavigate()
  const id = Number(resourceId)
  const [resource, setResource] = useState<LearningResource | null>(null)
  const [attachmentCount, setAttachmentCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [historyRefresh, setHistoryRefresh] = useState(0)

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) {
      setError('Resource not found.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [item, files] = await Promise.all([getResource(id), getResourceFiles(id)])
      setResource(item)
      setAttachmentCount(files.length)
    } catch (requestError) {
      setResource(null)
      setError((requestError as Error).message)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { void load() }, [load])

  const closeDialog = useCallback(() => {
    if (saving) return
    setDialog(null)
  }, [saving])

  const decide = async (decision: 'approved' | 'rejected') => {
    setSaving(true)
    setError(null)
    try {
      await reviewResource(id, decision, decision === 'rejected' ? reason.trim() : undefined)
      navigate('/admin/reviews', {
        replace: true,
        state: { message: decision === 'approved' ? 'Resource approved and published to the library.' : 'Resource rejected. The lecturer can now edit and resubmit it.' },
      })
    } catch (requestError) {
      const apiError = requestError as ApiError
      setDialog(null)
      setError(apiError.status === 409 ? 'This submission was already reviewed. The latest state is shown below.' : apiError.message)
      if (apiError.status === 409) {
        await load()
        setHistoryRefresh((value) => value + 1)
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="grid gap-6 lg:grid-cols-[1fr_340px]"><Skeleton className="h-[620px] rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>

  if (!resource) {
    return (
      <div className="flex min-h-96 flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
        <AlertCircle className="size-8 text-danger" aria-hidden="true" />
        <h2 className="mt-4 text-lg font-semibold text-card-foreground">Review unavailable</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{error || 'This resource could not be loaded.'}</p>
        <Button asChild variant="secondary" className="mt-5"><Link to="/admin/reviews">Return to review queue</Link></Button>
      </div>
    )
  }

  const pending = resource.status === 'pending'
  const rejectionLength = reason.trim().length

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link to="/admin/reviews"><ArrowLeft aria-hidden="true" /> Back to review queue</Link></Button>

      {error && <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {error}</div>}
      {!pending && <div className="flex items-center gap-3 rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground" role="status"><CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> This resource is now <strong className="capitalize text-foreground">{resource.status}</strong>. Its review actions are closed.</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <article className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-warning-soft text-warning"><BookOpenText className="size-6" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><Badge tone={pending ? 'warning' : resource.status === 'approved' ? 'success' : resource.status === 'rejected' ? 'danger' : 'neutral'} className="capitalize">{pending ? 'Pending review' : resource.status}</Badge><Badge tone="primary">{resource.subject.code}</Badge><Badge>{resource.category.name}</Badge></div>
                <h2 className="mt-4 text-2xl font-bold leading-tight tracking-[-0.035em] text-card-foreground sm:text-3xl">{resource.title}</h2>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{resource.description || 'No description has been provided for this resource.'}</p>
              </div>
            </div>
            <div className="mt-8 grid gap-3 border-t border-border pt-6 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4"><GraduationCap className="mt-0.5 size-4 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Subject</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.subject.name}</p></div></div>
              <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4"><FolderOpen className="mt-0.5 size-4 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Category</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.category.name}</p></div></div>
              <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4"><UserRound className="mt-0.5 size-4 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Uploader</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.uploader.fullName}</p></div></div>
              <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4"><CalendarDays className="mt-0.5 size-4 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Submitted</p><p className="mt-1 text-sm font-semibold text-card-foreground">{formatDateTime(resource.createdAt)}</p></div></div>
              <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4"><Clock3 className="mt-0.5 size-4 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Last updated</p><p className="mt-1 text-sm font-semibold text-card-foreground">{formatDateTime(resource.updatedAt)}</p></div></div>
            </div>
          </article>
          <AttachmentManager resource={resource} canManage={false} />
          <ReviewHistory resourceId={resource.id} refreshKey={historyRefresh} />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Decision</p>
            <h3 className="mt-2 text-lg font-bold text-card-foreground">Complete this review</h3>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Approval publishes the metadata immediately. Rejection returns actionable feedback to the lecturer.</p>
            <div className={`mt-4 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${attachmentCount > 0 ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'}`}><Paperclip className="size-3.5" aria-hidden="true" /> {attachmentCount} {attachmentCount === 1 ? 'attachment' : 'attachments'}</div>
            {attachmentCount === 0 && <p className="mt-2 text-[11px] leading-5 text-warning">At least one attachment is required before approval. Rejection remains available.</p>}
            <div className="mt-5 grid gap-2">
              <Button type="button" onClick={() => setDialog('approve')} disabled={!pending || attachmentCount === 0}><CheckCircle2 aria-hidden="true" /> Approve and publish</Button>
              <Button type="button" variant="outline" className="border-danger/30 text-danger hover:bg-danger-soft" onClick={() => { setReason(''); setDialog('reject') }} disabled={!pending}><XCircle aria-hidden="true" /> Reject with feedback</Button>
            </div>
          </section>
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft"><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Audit policy</p><p className="mt-2 text-xs leading-5 text-muted-foreground">Your identity and decision time are recorded server-side. Review records cannot be edited or deleted.</p></section>
        </aside>
      </div>

      <ModalDialog
        open={dialog === 'approve'}
        title="Approve this resource?"
        description="The resource will become visible in the public library as soon as this decision is saved."
        onClose={closeDialog}
        footer={<><Button type="button" variant="ghost" onClick={closeDialog} disabled={saving}>Cancel</Button><Button type="button" onClick={() => decide('approved')} disabled={saving}>{saving ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}{saving ? 'Approving…' : 'Approve resource'}</Button></>}
      />

      <ModalDialog
        open={dialog === 'reject'}
        title="Reject with feedback"
        description="Explain what the lecturer should change before submitting this resource again."
        onClose={closeDialog}
        footer={<><Button type="button" variant="ghost" onClick={closeDialog} disabled={saving}>Cancel</Button><Button type="button" className="bg-danger text-white hover:brightness-95" onClick={() => decide('rejected')} disabled={saving || rejectionLength < 10 || rejectionLength > 1000}>{saving ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <XCircle aria-hidden="true" />}{saving ? 'Rejecting…' : 'Reject resource'}</Button></>}
      >
        <label htmlFor="rejection-reason" className="text-sm font-semibold text-card-foreground">Feedback for the lecturer</label>
        <textarea id="rejection-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={1000} rows={6} placeholder="Describe the required corrections…" className="mt-2 w-full resize-y rounded-xl border border-input bg-background px-3 py-3 text-sm leading-6 text-foreground shadow-sm placeholder:text-muted-foreground" />
        <div className="mt-2 flex justify-between gap-4 text-[11px]"><span className={rejectionLength > 0 && rejectionLength < 10 ? 'text-danger' : 'text-muted-foreground'}>{rejectionLength > 0 && rejectionLength < 10 ? 'Enter at least 10 meaningful characters.' : 'Required · 10–1000 characters'}</span><span className="text-muted-foreground">{reason.length}/1000</span></div>
      </ModalDialog>
    </div>
  )
}
