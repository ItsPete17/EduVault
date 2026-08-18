import { AlertCircle, CheckCircle2, Clock3, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { getResourceReviews } from '@/services/reviews'
import type { ResourceReview } from '@/types/resource'

const formatDateTime = (value: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))

export function ReviewHistory({ resourceId, refreshKey = 0 }: { resourceId: number; refreshKey?: number }) {
  const [reviews, setReviews] = useState<ResourceReview[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    getResourceReviews(resourceId)
      .then((items) => {
        if (active) setReviews(items)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshKey, resourceId])

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7" aria-labelledby="review-history-heading">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Permanent audit trail</p>
          <h3 id="review-history-heading" className="mt-2 text-xl font-bold tracking-[-0.025em] text-card-foreground">Review history</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Earlier decisions remain available after metadata or attachment changes.</p>
        </div>
        <Clock3 className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>

      {loading ? (
        <div className="mt-6 space-y-3" aria-label="Loading review history">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : error ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      ) : reviews.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border bg-muted/25 px-5 py-8 text-center">
          <Clock3 className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-card-foreground">No decisions recorded yet</p>
          <p className="mt-1 text-xs text-muted-foreground">The first review decision will start this permanent timeline.</p>
        </div>
      ) : (
        <ol className="mt-6 space-y-3">
          {reviews.map((review) => {
            const approved = review.decision === 'approved'
            return (
              <li key={review.id} className="flex gap-3 rounded-xl border border-border bg-muted/20 p-4">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${approved ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                  {approved ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <XCircle className="size-4" aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={approved ? 'success' : 'danger'}>{approved ? 'Approved' : 'Rejected'}</Badge>
                    <span className="text-xs text-muted-foreground">by {review.reviewer.fullName}</span>
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-muted-foreground">{formatDateTime(review.createdAt)}</p>
                  {review.reason && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-danger-soft px-3 py-2 text-xs leading-5 text-danger">{review.reason}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
