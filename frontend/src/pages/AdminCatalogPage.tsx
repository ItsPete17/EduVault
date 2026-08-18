import { AlertCircle, Check, FolderTree, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  createCategory,
  createSubject,
  deleteCategory,
  deleteSubject,
  getCategories,
  getSubjects,
  updateCategory,
  updateSubject,
} from '@/services/catalog'
import type { Category, Subject } from '@/types/resource'

type SectionError = { area: 'categories' | 'subjects'; message: string } | null

function CategoryRow({ item, onChanged, onError }: {
  item: Category
  onChanged: () => void
  onError: (message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [name, setName] = useState(item.name)
  const [description, setDescription] = useState(item.description ?? '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      await updateCategory(item.id, { name: name.trim(), description: description.trim() || null })
      setEditing(false)
      onChanged()
    } catch (error) {
      onError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteCategory(item.id)
      onChanged()
    } catch (error) {
      onError((error as Error).message)
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      {editing ? (
        <div className="space-y-3">
          <div><label htmlFor={`category-name-${item.id}`} className="sr-only">Category name</label><Input id={`category-name-${item.id}`} value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={100} /></div>
          <div><label htmlFor={`category-description-${item.id}`} className="sr-only">Category description</label><Input id={`category-description-${item.id}`} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="Optional description" /></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={busy}><X aria-hidden="true" /> Cancel</Button><Button size="sm" onClick={save} disabled={busy || name.trim().length < 2}><Check aria-hidden="true" /> {busy ? 'Saving…' : 'Save'}</Button></div>
        </div>
      ) : confirming ? (
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-xs leading-5 text-warning">Delete <strong>{item.name}</strong>? This succeeds only when no resources use it.</p>
          <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button><Button size="sm" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Confirm delete'}</Button></div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FolderTree className="size-4" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-card-foreground">{item.name}</p><Badge>{item.slug}</Badge></div><p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description || 'No description provided.'}</p></div>
          <div className="flex gap-1"><Button variant="ghost" size="icon" className="size-8" onClick={() => setEditing(true)} aria-label={`Edit ${item.name}`}><Pencil className="size-3.5" aria-hidden="true" /></Button><Button variant="ghost" size="icon" className="size-8" onClick={() => setConfirming(true)} aria-label={`Delete ${item.name}`}><Trash2 className="size-3.5" aria-hidden="true" /></Button></div>
        </div>
      )}
    </li>
  )
}

function SubjectRow({ item, onChanged, onError }: {
  item: Subject
  onChanged: () => void
  onError: (message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [name, setName] = useState(item.name)
  const [code, setCode] = useState(item.code)
  const [description, setDescription] = useState(item.description ?? '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      await updateSubject(item.id, { name: name.trim(), code: code.trim(), description: description.trim() || null })
      setEditing(false)
      onChanged()
    } catch (error) {
      onError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteSubject(item.id)
      onChanged()
    } catch (error) {
      onError((error as Error).message)
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      {editing ? (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_120px]"><div><label htmlFor={`subject-name-${item.id}`} className="sr-only">Subject name</label><Input id={`subject-name-${item.id}`} value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={150} /></div><div><label htmlFor={`subject-code-${item.id}`} className="sr-only">Subject code</label><Input id={`subject-code-${item.id}`} value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} minLength={2} maxLength={30} /></div></div>
          <div><label htmlFor={`subject-description-${item.id}`} className="sr-only">Subject description</label><Input id={`subject-description-${item.id}`} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="Optional description" /></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={busy}><X aria-hidden="true" /> Cancel</Button><Button size="sm" onClick={save} disabled={busy || name.trim().length < 2 || code.trim().length < 2}><Check aria-hidden="true" /> {busy ? 'Saving…' : 'Save'}</Button></div>
        </div>
      ) : confirming ? (
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-xs leading-5 text-warning">Delete <strong>{item.code}</strong>? This succeeds only when no resources use it.</p>
          <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button><Button size="sm" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Confirm delete'}</Button></div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <Badge tone="primary" className="mt-0.5 shrink-0">{item.code}</Badge>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-card-foreground">{item.name}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description || 'No description provided.'}</p></div>
          <div className="flex gap-1"><Button variant="ghost" size="icon" className="size-8" onClick={() => setEditing(true)} aria-label={`Edit ${item.name}`}><Pencil className="size-3.5" aria-hidden="true" /></Button><Button variant="ghost" size="icon" className="size-8" onClick={() => setConfirming(true)} aria-label={`Delete ${item.name}`}><Trash2 className="size-3.5" aria-hidden="true" /></Button></div>
        </div>
      )}
    </li>
  )
}

export function AdminCatalogPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState<SectionError>(null)
  const [categoryName, setCategoryName] = useState('')
  const [categoryDescription, setCategoryDescription] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [subjectCode, setSubjectCode] = useState('')
  const [subjectDescription, setSubjectDescription] = useState('')
  const [creating, setCreating] = useState<'category' | 'subject' | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([getCategories(), getSubjects()])
      .then(([categoryItems, subjectItems]) => {
        if (!active) return
        setCategories(categoryItems)
        setSubjects(subjectItems)
      })
      .catch((requestError: Error) => {
        if (active) setError({ area: 'categories', message: requestError.message })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refresh])

  const changed = () => {
    setError(null)
    setRefresh((value) => value + 1)
  }

  const submitCategory = async (event: FormEvent) => {
    event.preventDefault()
    setCreating('category')
    setError(null)
    try {
      await createCategory({ name: categoryName.trim(), description: categoryDescription.trim() || undefined })
      setCategoryName('')
      setCategoryDescription('')
      changed()
    } catch (requestError) {
      setError({ area: 'categories', message: (requestError as Error).message })
    } finally {
      setCreating(null)
    }
  }

  const submitSubject = async (event: FormEvent) => {
    event.preventDefault()
    setCreating('subject')
    setError(null)
    try {
      await createSubject({ name: subjectName.trim(), code: subjectCode.trim(), description: subjectDescription.trim() || undefined })
      setSubjectName('')
      setSubjectCode('')
      setSubjectDescription('')
      changed()
    } catch (requestError) {
      setError({ area: 'subjects', message: (requestError as Error).message })
    } finally {
      setCreating(null)
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Administration</p>
        <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Catalog management</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Maintain the PostgreSQL-backed categories and subjects used to classify every resource.</p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center justify-between"><div><h3 className="text-base font-semibold text-card-foreground">Categories</h3><p className="mt-1 text-xs text-muted-foreground">Teaching purpose or material classification</p></div><Badge>{categories.length}</Badge></div>
          <form onSubmit={submitCategory} className="mt-5 space-y-3 rounded-xl bg-muted/55 p-4">
            <div><label htmlFor="new-category-name" className="text-xs font-semibold text-foreground">New category</label><Input id="new-category-name" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} minLength={2} maxLength={100} required placeholder="e.g. Lecture Notes" className="mt-2" /></div>
            <div><label htmlFor="new-category-description" className="sr-only">Category description</label><Input id="new-category-description" value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} maxLength={2000} placeholder="Optional description" /></div>
            <Button type="submit" size="sm" disabled={creating === 'category'}><Plus aria-hidden="true" /> {creating === 'category' ? 'Creating…' : 'Add category'}</Button>
          </form>
          {error?.area === 'categories' && <div className="mt-4 flex gap-2 rounded-lg bg-danger-soft p-3 text-xs text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" />{error.message}</div>}
          {loading ? <div className="mt-4 space-y-3">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-24 rounded-xl" />)}</div> : categories.length ? <ul className="mt-4 space-y-3">{categories.map((item) => <CategoryRow key={item.id} item={item} onChanged={changed} onError={(message) => setError({ area: 'categories', message })} />)}</ul> : <p className="mt-5 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No categories have been created yet.</p>}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center justify-between"><div><h3 className="text-base font-semibold text-card-foreground">Subjects</h3><p className="mt-1 text-xs text-muted-foreground">Academic course names and unique codes</p></div><Badge>{subjects.length}</Badge></div>
          <form onSubmit={submitSubject} className="mt-5 space-y-3 rounded-xl bg-muted/55 p-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]"><div><label htmlFor="new-subject-name" className="text-xs font-semibold text-foreground">New subject</label><Input id="new-subject-name" value={subjectName} onChange={(event) => setSubjectName(event.target.value)} minLength={2} maxLength={150} required placeholder="Database Systems" className="mt-2" /></div><div><label htmlFor="new-subject-code" className="text-xs font-semibold text-foreground">Code</label><Input id="new-subject-code" value={subjectCode} onChange={(event) => setSubjectCode(event.target.value.toUpperCase())} minLength={2} maxLength={30} required placeholder="DBS301" className="mt-2" /></div></div>
            <div><label htmlFor="new-subject-description" className="sr-only">Subject description</label><Input id="new-subject-description" value={subjectDescription} onChange={(event) => setSubjectDescription(event.target.value)} maxLength={2000} placeholder="Optional description" /></div>
            <Button type="submit" size="sm" disabled={creating === 'subject'}><Plus aria-hidden="true" /> {creating === 'subject' ? 'Creating…' : 'Add subject'}</Button>
          </form>
          {error?.area === 'subjects' && <div className="mt-4 flex gap-2 rounded-lg bg-danger-soft p-3 text-xs text-danger" role="alert"><AlertCircle className="size-4 shrink-0" aria-hidden="true" />{error.message}</div>}
          {loading ? <div className="mt-4 space-y-3">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-24 rounded-xl" />)}</div> : subjects.length ? <ul className="mt-4 space-y-3">{subjects.map((item) => <SubjectRow key={item.id} item={item} onChanged={changed} onError={(message) => setError({ area: 'subjects', message })} />)}</ul> : <p className="mt-5 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No subjects have been created yet.</p>}
        </section>
      </div>
    </div>
  )
}
