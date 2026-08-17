import { Bookmark, Download, FileArchive, FileText, PlaySquare, Presentation, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { LearningResource, ResourceFileType } from '@/types/resource'

const fileIcons: Record<ResourceFileType, LucideIcon> = {
  PDF: FileText,
  DOCX: FileText,
  PPTX: Presentation,
  MP4: PlaySquare,
  ZIP: FileArchive,
}

const fileTones: Record<ResourceFileType, string> = {
  PDF: 'bg-danger-soft text-danger',
  DOCX: 'bg-primary-soft text-primary',
  PPTX: 'bg-warning-soft text-warning',
  MP4: 'bg-success-soft text-success',
  ZIP: 'bg-muted text-muted-foreground',
}

export function ResourceCard({ resource, view = 'grid' }: { resource: LearningResource; view?: 'grid' | 'list' }) {
  const Icon = fileIcons[resource.fileType]

  return (
    <article className={cn(
      'group border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_12px_30px_rgba(15,23,42,0.08)]',
      view === 'grid' ? 'flex h-full flex-col rounded-xl p-5' : 'flex flex-col gap-4 rounded-xl p-4 sm:flex-row sm:items-center',
    )}>
      <div className={cn('flex items-start justify-between', view === 'list' && 'sm:w-14 sm:shrink-0')}>
        <span className={cn('grid place-items-center rounded-xl', fileTones[resource.fileType], view === 'grid' ? 'size-11' : 'size-11')}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        {view === 'grid' && (
          <Button variant="ghost" size="icon" className="-mr-2 -mt-2 size-9" aria-label={`Save ${resource.title}`} title="Saving resources will be added later">
            <Bookmark className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className={cn('min-w-0', view === 'grid' ? 'mt-4 flex-1' : 'flex-1')}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge tone="primary">{resource.subjectCode}</Badge>
          <span className="text-[11px] font-medium text-muted-foreground">{resource.category}</span>
        </div>
        <h2 className="line-clamp-2 text-[15px] font-semibold leading-5 text-card-foreground transition group-hover:text-primary">{resource.title}</h2>
        <p className={cn('mt-2 text-xs leading-5 text-muted-foreground', view === 'grid' ? 'line-clamp-2' : 'line-clamp-1 max-w-2xl')}>{resource.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><UserRound className="size-3" aria-hidden="true" /> {resource.uploader}</span>
          <span>{resource.uploadedAt}</span>
        </div>
      </div>

      <div className={cn('flex items-center justify-between border-border', view === 'grid' ? 'mt-4 border-t pt-4' : 'gap-5 sm:min-w-48 sm:justify-end')}>
        <div>
          <p className="text-xs font-semibold text-card-foreground">{resource.fileType} · {resource.fileSize}</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Download className="size-3" aria-hidden="true" /> {resource.downloads} downloads</p>
        </div>
        <Button variant="secondary" size="sm" title="Resource details will be connected in a later phase">View</Button>
      </div>
    </article>
  )
}

