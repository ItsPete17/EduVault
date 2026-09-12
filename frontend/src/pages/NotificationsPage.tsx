import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyCourse, ErrorNotice, LoadingCourse, Pagination, panelClass } from '@/components/courses/course-ui'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Notification, Page } from '@/types/course'

export function NotificationsPage() {
  const [page, setPage] = useState(1); const [unreadOnly, setUnreadOnly] = useState(false)
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const list = useCourseData<Page<Notification>>(courseUrl('/notifications', { page, unreadOnly }))
  async function mark(id?: number) {
    setBusy(true); setError(null)
    try { if (id) await courseApi.patch(`/notifications/${id}/read`); else await courseApi.post('/notifications/read-all'); list.refresh(); window.dispatchEvent(new Event('eduvault:notifications')) }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">Notifications</h2><Button variant="secondary" disabled={busy} onClick={() => mark()}>Mark all read</Button></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={(event) => { setUnreadOnly(event.target.checked); setPage(1) }} />Unread only</label><ErrorNotice error={error || list.error} />{list.loading && <LoadingCourse />}{list.data && <>{list.data.items.map((notice) => <article key={notice.id} className={`${panelClass} space-y-3`}><div className="flex flex-wrap gap-2"><h3 className="font-semibold">{notice.title}</h3>{!notice.readAt && <Badge tone="primary">Unread</Badge>}</div><p className="text-sm leading-6">{notice.message}</p><p className="text-sm text-muted-foreground">{new Date(notice.createdAt).toLocaleString()}</p><div className="flex flex-wrap gap-3">{notice.available && notice.targetUrl ? <Button asChild variant="secondary"><Link to={notice.targetUrl}>Open</Link></Button> : <span className="text-sm text-muted-foreground">Target no longer available to your account.</span>}{!notice.readAt && <Button variant="outline" disabled={busy} onClick={() => mark(notice.id)}>Mark read</Button>}</div></article>)}{!list.data.total && <EmptyCourse>{unreadOnly ? 'You have no unread notifications.' : 'No notifications yet.'}</EmptyCourse>}<Pagination data={list.data} onPage={setPage} /></>}</div>
}
