import type { ReactNode } from 'react'
import { AlertCircle, BookOpen, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Page } from '@/types/course'

export const fieldClass = 'w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'
export const panelClass = 'rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6'
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-2 text-sm font-semibold text-foreground">{label}{children}</label>
}
export function ErrorNotice({ error }: { error: string | null }) {
  return error ? <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft p-4 text-sm text-danger"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</div> : null
}
export function LoadingCourse() { return <p role="status" className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Loading class workspace…</p> }
export function EmptyCourse({ children }: { children: ReactNode }) { return <div className="grid justify-items-center gap-3 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground"><BookOpen className="size-6" aria-hidden="true" />{children}</div> }
export function Pagination({ data, onPage }: { data: Pick<Page<unknown>, 'page' | 'pages' | 'total'>; onPage: (page: number) => void }) {
  return <nav aria-label="Page navigation" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"><span>{data.total} results · Page {data.page} of {Math.max(1, data.pages)}</span><div className="flex gap-2"><Button variant="secondary" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</Button><Button variant="secondary" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}>Next</Button></div></nav>
}
