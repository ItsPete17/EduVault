import { CalendarClock, Download } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { DownloadHistoryItem } from '@/types/resource'

export function DownloadHistoryCard({ item }: { item: DownloadHistoryItem }) {
  const snapshot = item.snapshot
  const current = item.available && item.resource?.status === 'approved' ? item.resource : null
  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-soft sm:flex-row sm:items-center">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Download className="size-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-2">
          {snapshot?.subjectCode && <Badge tone="primary">{snapshot.subjectCode}</Badge>}
          {snapshot?.categoryName && <Badge>{snapshot.categoryName}</Badge>}
          {!current && <Badge>No longer public</Badge>}
        </div>
        <h3 className="mt-2 break-words font-semibold text-card-foreground">{snapshot?.resourceTitle ?? 'Historical details unavailable'}</h3>
        <p className="mt-1 break-words text-xs text-muted-foreground">{snapshot?.originalFilename ?? 'This older event has no safely reconstructable file snapshot.'}</p>
        {snapshot && <p className="mt-1 text-xs text-muted-foreground">{snapshot.subjectName}{snapshot.fileSize !== null ? ` - ${snapshot.fileSize.toLocaleString()} bytes` : ''} - Details at download time</p>}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarClock className="size-3.5" aria-hidden="true" />{new Date(item.downloadedAt).toLocaleString()}</p>
      </div>
      {current && <Button asChild variant="secondary" size="sm"><Link to={`/resources/${current.id}`}>View current resource</Link></Button>}
    </article>
  )
}
