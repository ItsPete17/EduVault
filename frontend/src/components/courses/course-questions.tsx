import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Course, Page, Question, Reply } from '@/types/course'
import type { LearningResource } from '@/types/resource'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from './course-ui'

function QuestionThread({ question, readOnly, onChanged }: { question: Question; readOnly: boolean; onChanged: () => void }) {
  const [page, setPage] = useState(1); const [body, setBody] = useState(''); const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false); const [edit, setEdit] = useState<Reply | 'question' | null>(null)
  const [removal, setRemoval] = useState<Reply | 'question' | null>(null)
  const replies = useCourseData<Page<Reply>>(courseUrl(`/questions/${question.id}/replies`, { page }))
  async function run(action: () => Promise<unknown>) {
    setError(null); setBusy(true)
    try { await action(); setBody(''); setEdit(null); setRemoval(null); replies.refresh(); onChanged() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  function reply(event: FormEvent) { event.preventDefault(); void run(() => courseApi.post(`/questions/${question.id}/replies`, { body })) }
  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget)
    void run(() => edit === 'question' ? courseApi.put(`/questions/${question.id}`, { title: form.get('title'), body: form.get('body') }) : courseApi.put(`/replies/${(edit as Reply).id}`, { body: form.get('body') }))
  }
  return <div className="mt-4 space-y-4 border-t border-border pt-4"><p className="whitespace-pre-wrap break-words text-base leading-7">{question.body}</p><ErrorNotice error={error || replies.error} />
    {!readOnly && <div className="flex flex-wrap gap-2">{question.canEdit && <Button variant="secondary" onClick={() => setEdit('question')}>Edit question</Button>}{question.canModerate && <><Button variant="secondary" disabled={busy} onClick={() => run(() => courseApi.patch(`/questions/${question.id}`, { status: question.status === 'open' ? 'resolved' : 'open' }))}>{question.status === 'open' ? 'Mark resolved' : 'Reopen question'}</Button><Button variant="secondary" disabled={busy} onClick={() => run(() => courseApi.patch(`/questions/${question.id}`, { isPinned: !question.isPinned }))}>{question.isPinned ? 'Unpin question' : 'Pin question'}</Button><Button variant="outline" disabled={busy || question.isHidden} onClick={() => setRemoval('question')}>Hide question</Button></>}</div>}
    {replies.loading && <LoadingCourse />}{replies.data && <><div className="space-y-3">{replies.data.items.map((item) => <article key={item.id} className="rounded-lg border border-border bg-muted/30 p-4"><p className="text-sm font-semibold">{item.author.fullName} <span className="font-normal text-muted-foreground">· {item.author.role} · {new Date(item.createdAt).toLocaleString()}</span></p><p className="mt-2 whitespace-pre-wrap break-words text-base leading-7">{item.body}</p>{!readOnly && !item.isHidden && <div className="mt-3 flex gap-2">{item.canEdit && <Button variant="secondary" onClick={() => setEdit(item)}>Edit reply</Button>}{(item.canEdit || question.canModerate) && <Button variant="outline" onClick={() => setRemoval(item)}>Remove reply</Button>}</div>}</article>)}</div><Pagination data={replies.data} onPage={setPage} /></>}
    {!readOnly && !question.isHidden && <form onSubmit={reply} className="space-y-3"><Field label="Your reply"><textarea className={fieldClass} value={body} onChange={(event) => setBody(event.target.value)} required minLength={1} maxLength={5000} rows={3} /></Field><Button type="submit" disabled={busy}>Post reply</Button></form>}
    <ModalDialog open={Boolean(edit)} title="Edit your post" onClose={() => setEdit(null)} footer={<Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>}>{edit && <form onSubmit={saveEdit} className="space-y-4"><ErrorNotice error={error} />{edit === 'question' && <Field label="Question title"><input className={fieldClass} name="title" defaultValue={question.title} minLength={3} maxLength={180} required /></Field>}<Field label="Post body"><textarea name="body" className={fieldClass} rows={5} defaultValue={edit === 'question' ? question.body : edit.body} required minLength={edit === 'question' ? 3 : 1} maxLength={5000} /></Field><Button type="submit" disabled={busy}>Save post</Button></form>}</ModalDialog>
    <ModalDialog open={Boolean(removal)} title="Remove this post?" description="A removed-post placeholder will remain. Replies and historical authorship are preserved." onClose={() => setRemoval(null)} footer={<><Button variant="secondary" onClick={() => setRemoval(null)}>Cancel</Button><Button disabled={busy} onClick={() => removal && run(() => removal === 'question' ? courseApi.patch(`/questions/${question.id}`, { isHidden: true }) : courseApi.delete(`/replies/${removal.id}`))}>Confirm removal</Button></>}><ErrorNotice error={error} /></ModalDialog>
  </div>
}

export function CourseQuestions({ courseId, resourceId, readOnly = false }: { courseId?: number; resourceId?: number; readOnly?: boolean }) {
  const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [status, setStatus] = useState(''); const [unanswered, setUnanswered] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null); const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const root = resourceId ? `/resources/${resourceId}/questions` : `/courses/${courseId}/questions`
  const list = useCourseData<Page<Question>>(courseUrl(root, { courseId: resourceId ? courseId : undefined, page, search, status, unanswered }))
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null); const form = new FormData(event.currentTarget)
    try { await courseApi.post(`/resources/${resourceId}/questions`, { courseId: courseId || null, title: form.get('title'), body: form.get('body') }); setAsking(false); list.refresh() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-semibold">Questions & discussion</h3>{resourceId && !readOnly && <Button onClick={() => setAsking(true)}>Ask a question</Button>}</div>{!resourceId && <p className="text-sm text-muted-foreground">Open a class resource to ask a question. Conversations stay within their selected class.</p>}
    <div className="grid items-end gap-3 sm:grid-cols-3"><Field label="Search questions"><input className={fieldClass} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} maxLength={200} /></Field><Field label="Question status"><select className={fieldClass} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All questions</option><option value="open">Open</option><option value="resolved">Resolved</option></select></Field><label className="flex items-center gap-2 py-3 text-sm"><input type="checkbox" checked={unanswered} onChange={(event) => { setUnanswered(event.target.checked); setPage(1) }} />Unanswered only</label></div><ErrorNotice error={error || list.error} />{list.loading && <LoadingCourse />}
    {list.data && <>{list.data.items.map((question) => <article key={question.id} className={panelClass}><div className="flex flex-wrap items-start justify-between gap-3"><button className="text-left font-semibold hover:text-primary" onClick={() => setExpanded(expanded === question.id ? null : question.id)} aria-expanded={expanded === question.id}>{question.title}</button><div className="flex gap-2">{question.isPinned && <Badge>Pinned</Badge>}<Badge tone={question.status === 'resolved' ? 'success' : 'warning'}>{question.status === 'resolved' ? 'Resolved' : 'Open'}</Badge></div></div><p className="mt-2 text-sm text-muted-foreground">{question.author.fullName} · {question.replyCount} replies · {new Date(question.createdAt).toLocaleDateString()}</p>{!resourceId && <Link className="mt-2 inline-block text-sm text-primary hover:underline" to={`/resources/${question.resourceId}?courseId=${courseId}`}>Open related resource</Link>}{expanded === question.id && <QuestionThread question={question} readOnly={readOnly} onChanged={list.refresh} />}</article>)}{!list.data.total && <EmptyCourse>No questions match these filters.</EmptyCourse>}<Pagination data={list.data} onPage={setPage} /></>}
    <ModalDialog open={asking} title="Ask a resource question" onClose={() => setAsking(false)} footer={<Button variant="secondary" onClick={() => setAsking(false)}>Cancel</Button>}><form onSubmit={ask} className="space-y-4"><ErrorNotice error={error} /><Field label="Question title"><input name="title" required minLength={3} maxLength={180} className={fieldClass} /></Field><Field label="What would you like explained?"><textarea name="body" required minLength={3} maxLength={5000} rows={5} className={fieldClass} /></Field><Button disabled={busy} type="submit">Post question</Button></form></ModalDialog>
  </section>
}

export function ResourceDiscussion({ resource }: { resource: LearningResource }) {
  const [params, setParams] = useSearchParams()
  const courses = useCourseData<Page<Course>>(resource.visibility === 'course' ? courseUrl('/courses', { resourceId: resource.id, size: 100 }) : null)
  const requested = Number(params.get('courseId'))
  const eligible = courses.data?.items.filter((course) => course.canManage || course.enrollmentStatus === 'active') || []
  const selected = eligible.find((course) => course.id === requested) || (!requested && eligible.length === 1 ? eligible[0] : undefined)
  if (resource.visibility !== 'course') return <CourseQuestions resourceId={resource.id} readOnly={resource.status !== 'approved'} />
  return <div className={`${panelClass} space-y-4`}><ErrorNotice error={courses.error} />{courses.loading && <LoadingCourse />}{courses.data && <><Field label="Discussion class"><select className={fieldClass} value={selected?.id || ''} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value) next.set('courseId', event.target.value); else next.delete('courseId'); setParams(next, { replace: true }) }}><option value="">Choose an authorized class</option>{eligible.map((course) => <option key={course.id} value={course.id}>{course.title} · {course.section}</option>)}</select></Field>{selected ? <CourseQuestions key={selected.id} resourceId={resource.id} courseId={selected.id} readOnly={selected.status === 'archived' || resource.status !== 'approved'} /> : <EmptyCourse>Select a class you currently belong to. Discussions from other classes are not available.</EmptyCourse>}</>}</div>
}
