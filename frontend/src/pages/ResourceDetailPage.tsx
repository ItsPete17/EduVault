import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpenText,
  CalendarDays,
  Edit3,
  FolderOpen,
  GraduationCap,
  LoaderCircle,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { AttachmentManager } from '@/components/attachment-manager'
import { ResourceDiscussion } from '@/components/courses/course-questions'
import { ReviewHistory } from '@/components/review-history'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { getSavedResourceIds, removeSavedResource, saveResource } from '@/services/saved-resources'
import { getResource, recordResourceView } from '@/services/resources'
import type { LearningResource, ResourceStatus } from '@/types/resource'

const statusTone: Record<ResourceStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  archived: 'neutral',
}

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric',
}).format(new Date(value))

export function ResourceDetailPage() {
  const { resourceId } = useParams()
  const location = useLocation()
  const { user } = useAuth()
  const id = Number(resourceId)
  const [resource, setResource] = useState<LearningResource | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState((location.state as { message?: string } | null)?.message ?? null)

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) {
      setError('Resource not found.')
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setResource(null)
    setError(null)
    getResource(id)
      .then((item) => {
        if (active) setResource(item)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id])

  useEffect(() => {
    if (!resource || !user) return
    let active = true
    recordResourceView(resource.id).catch(() => undefined)
    if (resource.status !== 'approved') {
      setSaved(false)
      return () => { active = false }
    }
    getSavedResourceIds([resource.id])
      .then((ids) => {
        if (active) setSaved(ids.includes(resource.id))
      })
      .catch((requestError: Error) => {
        if (active) setActionError(requestError.message)
      })
    return () => { active = false }
  }, [resource, user])

  const handleSavedToggle = async () => {
    if (!resource) return
    setSaving(true)
    setActionError(null)
    try {
      if (saved) {
        await removeSavedResource(resource.id)
        setSaved(false)
        setNotice('Removed from Saved Resources.')
      } else {
        await saveResource(resource.id)
        setSaved(true)
        setNotice('Saved for quick access.')
      }
    } catch (requestError) {
      setActionError((requestError as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="grid gap-6 lg:grid-cols-[1fr_320px]"><Skeleton className="h-[520px] rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>
  }

  if (!resource) {
    return (
      <div className="flex min-h-96 flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
        <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><AlertCircle className="size-5" aria-hidden="true" /></span>
        <h2 className="mt-4 text-lg font-semibold text-card-foreground">Resource not available</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{error || 'This record does not exist or is not visible to your account.'}</p>
        <Button asChild variant="secondary" className="mt-5"><Link to="/library">Return to library</Link></Button>
      </div>
    )
  }

  const isOwner = user?.id === resource.uploader.id
  const canManage = user?.role === 'admin' || (user?.role === 'lecturer' && isOwner)
  const canSeeStatus = Boolean(canManage)
  const backPath = user?.role === 'lecturer' && isOwner ? '/my-resources' : '/library'

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link to={backPath}><ArrowLeft aria-hidden="true" /> {backPath === '/library' ? 'Back to library' : 'Back to my resources'}</Link></Button>

      {notice && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success" role="status">
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">Dismiss</button>
        </div>
      )}
      {actionError && (
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{actionError}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <article className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><BookOpenText className="size-6" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="primary">{resource.subject.code}</Badge>
                <Badge>{resource.category.name}</Badge>
                {resource.visibility === 'course' && <Badge tone="warning">Course-only</Badge>}
                {canSeeStatus && <Badge tone={statusTone[resource.status]} className="capitalize">{resource.status}</Badge>}
              </div>
              <h2 className="mt-4 text-2xl font-bold leading-tight tracking-[-0.035em] text-card-foreground sm:text-3xl">{resource.title}</h2>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{resource.description || 'No description has been provided for this resource.'}</p>
            </div>
          </div>

          {resource.status === 'rejected' && canSeeStatus && resource.rejectionReason && (
            <div className="mt-7 rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm leading-6 text-danger">
              <strong>Review feedback:</strong> {resource.rejectionReason}
            </div>
          )}

          <div className="mt-8 grid gap-3 border-t border-border pt-6 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4">
              <GraduationCap className="mt-0.5 size-4 text-primary" aria-hidden="true" />
              <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Subject</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.subject.name}</p></div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4">
              <FolderOpen className="mt-0.5 size-4 text-primary" aria-hidden="true" />
              <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Category</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.category.name}</p></div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4">
              <UserRound className="mt-0.5 size-4 text-primary" aria-hidden="true" />
              <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Uploader</p><p className="mt-1 text-sm font-semibold text-card-foreground">{resource.uploader.fullName}</p></div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-muted/55 p-4">
              <CalendarDays className="mt-0.5 size-4 text-primary" aria-hidden="true" />
              <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Created</p><p className="mt-1 text-sm font-semibold text-card-foreground">{formatDate(resource.createdAt)}</p></div>
            </div>
          </div>
          </article>
          <AttachmentManager
            resource={resource}
            canManage={Boolean(canManage && resource.status !== 'archived')}
            onResourceChanged={() => {
              getResource(id).then(setResource).catch((requestError: Error) => setError(requestError.message))
            }}
          />
          {canManage && <ReviewHistory resourceId={resource.id} />}
          {user && <ResourceDiscussion key={resource.id} resource={resource} />}
        </div>

        <aside className="space-y-4">
          {resource.status === 'approved' && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
              <h3 className="text-sm font-semibold text-card-foreground">Keep this resource handy</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Saved Resources remain personal and always follow the resource's current approval state.</p>
              {user ? (
                <Button type="button" variant={saved ? 'secondary' : 'default'} className="mt-4 w-full" onClick={handleSavedToggle} disabled={saving} aria-pressed={saved}>
                  {saving ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
                  {saving ? 'Updating…' : saved ? 'Saved · Remove' : 'Save resource'}
                </Button>
              ) : (
                <Button asChild variant="secondary" className="mt-4 w-full"><Link to="/login" state={{ from: location.pathname }}><Bookmark aria-hidden="true" /> Sign in to save</Link></Button>
              )}
            </section>
          )}
          {canManage && resource.status !== 'archived' && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
              <h3 className="text-sm font-semibold text-card-foreground">Manage metadata</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Changes are authorization-checked by the backend. Editing approved or rejected content returns it to pending review.</p>
              <Button asChild className="mt-4 w-full"><Link to={`/resources/${resource.id}/edit`}><Edit3 aria-hidden="true" /> Edit resource</Link></Button>
            </section>
          )}
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary"><ShieldCheck className="size-5" aria-hidden="true" /></span>
            <h3 className="mt-4 text-sm font-semibold text-card-foreground">Private, authorized files</h3>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Signing in is required before file content is delivered. PDF previews are temporary and history-free; explicit downloads are recorded in your personal history.</p>
          </section>
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Last updated</p>
            <p className="mt-2 text-sm font-semibold text-card-foreground">{formatDate(resource.updatedAt)}</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
