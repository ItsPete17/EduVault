import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorNotice, Field, fieldClass, panelClass } from '@/components/courses/course-ui'
import { courseApi } from '@/services/courses'
import type { Enrollment } from '@/types/course'

export function JoinClassPage() {
  const [code, setCode] = useState(''); const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Enrollment | null>(null); const [busy, setBusy] = useState(false)
  async function join(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(null)
    try { setResult(await courseApi.post<Enrollment>('/courses/join', { joinCode: code.trim() })); setCode('') }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }
  return <section className={`${panelClass} mx-auto max-w-xl space-y-5`}><h2 className="text-2xl font-bold">Join a class</h2><p className="text-sm text-muted-foreground">Enter the class code shared by your instructor. Some classes require approval before you can access materials.</p><ErrorNotice error={error} />
    {result ? <div role="status" className="space-y-4"><p>{result.status === 'pending' ? 'Your request is pending instructor approval.' : 'You are enrolled. Your class is now available.'}</p><Button asChild><Link to="/classes">Go to My Classes</Link></Button></div> : <form onSubmit={join} className="space-y-4"><Field label="Join code"><input className={`${fieldClass} font-mono uppercase tracking-widest`} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" minLength={8} maxLength={24} required /></Field><Button type="submit" disabled={busy}>{busy ? 'Joining…' : 'Join class'}</Button></form>}
  </section>
}
