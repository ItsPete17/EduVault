import { ArrowRight, BookOpenText, CalendarDays, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { LearningResource, ResourceStatus } from '@/types/resource'

const statusTone: Record<ResourceStatus, 'neutral' | 'primary' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  archived: 'neutral',
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
}

export function ResourceCard({
  resource,
  view = 'grid',
  showStatus = false,
  courseId,
}: {
  resource: LearningResource
  view?: 'grid' | 'list'
  showStatus?: boolean
  courseId?: number
}) {

  return (
    <article className={cn(
      'group border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_12px_30px_rgba(15,23,42,0.08)]',
      view === 'grid' ? 'flex h-full flex-col rounded-xl p-5' : 'flex flex-col gap-4 rounded-xl p-4 sm:flex-row sm:items-center',
    )}>
      <div className={cn('flex items-start justify-between', view === 'list' && 'sm:w-14 sm:shrink-0')}>
        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
          <BookOpenText className="size-5" aria-hidden="true" />
        </span>
        {view === 'grid' && showStatus && <Badge tone={statusTone[resource.status]} className="capitalize">{resource.status}</Badge>}
      </div>

      <div className={cn('min-w-0', view === 'grid' ? 'mt-4 flex-1' : 'flex-1')}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge tone="primary">{resource.subject.code}</Badge>
          {resource.visibility === 'course' && <Badge tone="warning">Course-only</Badge>}
          <span className="text-[11px] font-medium text-muted-foreground">{resource.category.name}</span>
          {view === 'list' && showStatus && <Badge tone={statusTone[resource.status]} className="capitalize">{resource.status}</Badge>}
        </div>
        <h2 className="line-clamp-2 text-[15px] font-semibold leading-5 text-card-foreground transition group-hover:text-primary">{resource.title}</h2>
        <p className={cn('mt-2 text-xs leading-5 text-muted-foreground', view === 'grid' ? 'line-clamp-2' : 'line-clamp-1 max-w-2xl')}>{resource.description || 'No description has been provided.'}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><UserRound className="size-3" aria-hidden="true" /> {resource.uploader.fullName}</span>
          <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" aria-hidden="true" /> {formatDate(resource.createdAt)}</span>
        </div>
      </div>

      <div className={cn('flex items-center justify-between border-border', view === 'grid' ? 'mt-4 border-t pt-4' : 'gap-5 sm:min-w-48 sm:justify-end')}>
        <div>
          <p className="text-xs font-semibold text-card-foreground">{resource.subject.name}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Metadata record</p>
        </div>
        <Button asChild variant="secondary" size="sm"><Link to={`/resources/${resource.id}${courseId ? `?courseId=${courseId}` : ''}`}>View <ArrowRight aria-hidden="true" /></Link></Button>
      </div>
    </article>
  )
}
