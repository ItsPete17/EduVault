import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'

export function AccountField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId()
  return <label htmlFor={id} className="block space-y-2 text-sm font-medium text-foreground"><span>{label}</span><Input id={id} {...props} /></label>
}
export function AccountPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"><h2 className="text-lg font-semibold text-foreground">{title}</h2>{children}</section>
}
export function AccountNotice({ message, error = false }: { message: string; error?: boolean }) {
  if (!message) return null
  return <p role={error ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${error ? 'border-danger/20 bg-danger-soft text-danger' : 'border-border bg-muted text-foreground'}`}>{message}</p>
}
