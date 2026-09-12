import { useState, type FormEvent } from 'react'
import { Pin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Announcement, Course, Page } from '@/types/course'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from './course-ui'

export function CourseAnnouncements({ course, compact = false }: { course: Course; compact?: boolean }) {
  const [page, setPage] = useState(1); const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Announcement | null | undefined>(undefined)
  const [archiving, setArchiving] = useState<Announcement | null>(null)
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const root = `/courses/${course.id}/announcements`
  const list = useCourseData<Page<Announcement>>(courseUrl(root, { page, search, size: compact ? 3 : 10 }))
  const writable = course.canManage && course.status === 'active' && !compact
  async function run(action: () => Promise<unknown>) {
    setError(null); setBusy(true)
    try { await action(); setEditing(undefined); setArchiving(null); list.refresh() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    const data = { title: form.get('title'), body: form.get('body'), isPinned: form.get('pinned') === 'on' }
    void run(() => editing ? courseApi.put(`${root}/${editing.id}`, data) : courseApi.post(root, data))
  }
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-semibold">Announcements</h3>{writable && <Button onClick={() => setEditing(null)}>New announcement</Button>}</div><ErrorNotice error={error || list.error} />
    {!compact && <Field label="Search announcements"><input className={fieldClass} value={search} maxLength={200} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></Field>}
    {list.loading && <LoadingCourse />}{list.data && <>{list.data.items.map((item) => <article key={item.id} className={`${panelClass} space-y-3`}><h4 className="flex items-center gap-2 text-lg font-semibold">{item.isPinned && <Pin className="size-4 text-primary" aria-label="Pinned" />}{item.title}</h4><p className="whitespace-pre-wrap break-words text-base leading-7">{item.body}</p><p className="text-sm text-muted-foreground">{item.author.fullName} · {new Date(item.createdAt).toLocaleString()}</p>{writable && <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setEditing(item)}>Edit announcement</Button><Button variant="outline" disabled={busy} onClick={() => run(() => courseApi.put(`${root}/${item.id}`, { title: item.title, body: item.body, isPinned: !item.isPinned }))}>{item.isPinned ? 'Unpin' : 'Pin'}</Button><Button variant="outline" onClick={() => setArchiving(item)}>Archive</Button></div>}</article>)}{!list.data.total && <EmptyCourse>No announcements yet.</EmptyCourse>}{!compact && <Pagination data={list.data} onPage={setPage} />}</>}
    <ModalDialog open={editing !== undefined} title={editing ? 'Edit announcement' : 'New announcement'} onClose={() => setEditing(undefined)} footer={<Button variant="secondary" onClick={() => setEditing(undefined)}>Cancel</Button>} panelClassName="max-h-[90vh] overflow-y-auto">{editing !== undefined && <form key={editing?.id || 'new'} onSubmit={save} className="space-y-4"><ErrorNotice error={error} /><Field label="Announcement title"><input name="title" className={fieldClass} defaultValue={editing?.title} minLength={3} maxLength={180} required /></Field><Field label="Announcement body"><textarea name="body" rows={6} className={fieldClass} defaultValue={editing?.body} minLength={3} maxLength={10000} required /></Field><label className="flex gap-2 text-sm"><input type="checkbox" name="pinned" defaultChecked={editing?.isPinned} />Pin announcement</label><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Publish announcement'}</Button></form>}</ModalDialog>
    <ModalDialog open={Boolean(archiving)} title="Archive announcement?" description="It will no longer appear in the class feed. Its database record is retained." onClose={() => setArchiving(null)} footer={<><Button variant="secondary" onClick={() => setArchiving(null)}>Cancel</Button><Button disabled={busy} onClick={() => archiving && run(() => courseApi.delete(`${root}/${archiving.id}`))}>Archive announcement</Button></>}><ErrorNotice error={error} /></ModalDialog>
  </section>
}
