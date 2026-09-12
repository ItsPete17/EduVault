import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { EmptyCourse, ErrorNotice, Field, fieldClass, LoadingCourse, Pagination, panelClass } from '@/components/courses/course-ui'
import { useCourseData } from '@/hooks/use-course-data'
import { courseApi, courseUrl } from '@/services/courses'
import type { Page, Term } from '@/types/course'

function TermForm({ term, onSaved }: { term: Term | null; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setBusy(true)
    const form = new FormData(event.currentTarget)
    const data = { name: form.get('name'), code: form.get('code'), startDate: form.get('start'), endDate: form.get('end'), isActive: form.get('active') === 'on' }
    try { if (term) await courseApi.put(`/academic-terms/${term.id}`, data); else await courseApi.post('/academic-terms', data); onSaved() }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  return <form className="space-y-4" onSubmit={save}><ErrorNotice error={error} /><Field label="Term name"><input name="name" className={fieldClass} defaultValue={term?.name} minLength={2} maxLength={120} required /></Field><Field label="Term code"><input name="code" className={fieldClass} defaultValue={term?.code} pattern="[A-Za-z0-9_-]+" minLength={2} maxLength={30} required /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Start date"><input name="start" type="date" className={fieldClass} defaultValue={term?.startDate} required /></Field><Field label="End date"><input name="end" type="date" className={fieldClass} defaultValue={term?.endDate} required /></Field></div><label className="flex gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={term?.isActive ?? true} />Active term</label><p className="text-sm text-muted-foreground">Terms remain available historically. Dates cannot change after a class references the term.</p><Button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save term'}</Button></form>
}

export function AdminTermsPage() {
  const [page, setPage] = useState(1); const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Term | null | undefined>(undefined)
  const list = useCourseData<Page<Term>>(courseUrl('/academic-terms', { page, search }))
  return <div className="space-y-5"><div className="flex flex-wrap justify-between gap-3"><h2 className="text-2xl font-bold">Academic terms</h2><Button onClick={() => setEditing(null)}>Create term</Button></div><Field label="Search terms"><input className={fieldClass} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} maxLength={200} /></Field><ErrorNotice error={list.error} />{list.loading && <LoadingCourse />}{list.data && <><div className="grid gap-4 md:grid-cols-2">{list.data.items.map((term) => <article key={term.id} className={panelClass}><div className="flex justify-between gap-3"><h3 className="text-lg font-semibold">{term.name}</h3><Badge>{term.isActive ? 'Active' : 'Historical'}</Badge></div><p className="mt-2 text-sm text-muted-foreground">{term.code} · {term.startDate} – {term.endDate}</p><Button variant="secondary" className="mt-4" onClick={() => setEditing(term)}>Edit term</Button></article>)}</div>{!list.data.total && <EmptyCourse>No academic terms found.</EmptyCourse>}<Pagination data={list.data} onPage={setPage} /></>}
    <ModalDialog open={editing !== undefined} title={editing ? 'Edit term' : 'Create term'} onClose={() => setEditing(undefined)} footer={<Button variant="secondary" onClick={() => setEditing(undefined)}>Cancel</Button>}>{editing !== undefined && <TermForm key={editing?.id || 'new'} term={editing} onSaved={() => { setEditing(undefined); list.refresh() }} />}</ModalDialog></div>
}
