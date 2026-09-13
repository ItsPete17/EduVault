import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpenText, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AssistantHistory } from '@/components/assistant-history'
import { askAssistant, getAssistantCapabilities, type AssistantAnswer, type AssistantCapabilities } from '@/services/learning'

export function AssistantPage() {
  const [params] = useSearchParams()
  const positive = (name: string) => { const n = Number(params.get(name)); return Number.isSafeInteger(n) && n > 0 ? n : undefined }
  const resourceId = positive('resourceId'), courseId = positive('courseId')
  const [capabilities, setCapabilities] = useState<AssistantCapabilities | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null)
  const [busy, setBusy] = useState(false)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const output = useRef<HTMLDivElement>(null)
  useEffect(() => { let active = true; getAssistantCapabilities().then((data) => { if (active) setCapabilities(data) }).catch((cause: Error) => { if (active) setError(cause.message) }); return () => { active = false; controller.current?.abort() } }, [])
  useEffect(() => { controller.current?.abort(); setAnswer(null); setError(''); setBusy(false) }, [resourceId, courseId])
  async function send(text = question, intent?: string) {
    if (!text.trim() || busy) return
    const request = new AbortController(); controller.current = request
    setQuestion(text); setBusy(true); setError(''); setAnswer(null)
    try { const result = await askAssistant(text, intent, resourceId, courseId, request.signal); if (!request.signal.aborted) { setAnswer(result); setHistoryRevision((value) => value + 1); setTimeout(() => output.current?.focus(), 0) } }
    catch (cause) { if (!request.signal.aborted) setError((cause as Error).message) }
    finally { if (controller.current === request) setBusy(false) }
  }
  return <div className="mx-auto max-w-5xl space-y-6"><header className="rounded-2xl border border-border bg-card p-6 shadow-soft sm:p-8"><span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary"><BookOpenText className="size-4" aria-hidden="true" /> Your learning companion</span><h2 className="mt-3 text-3xl font-bold tracking-tight">Ask EduVault</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Find your next class, explore learning materials, or ask for an explanation grounded in sources you can access.</p><div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><span>{resourceId ? `Resource scope #${resourceId}` : courseId ? `Class scope #${courseId}` : 'Your accessible materials'}</span>{(resourceId || courseId) && <Link className="font-semibold text-primary" to="/assistant">Clear scope</Link>}<span>Read-only · each question searches current access</span></div></header>
    {capabilities && !capabilities.generation_enabled && <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">AI-generated explanations are not configured. Class information, study suggestions and source search still work.</p>}
    <section aria-label="Suggested questions" className="grid gap-2 sm:grid-cols-2">{(resourceId ? [{ intent: 'grounded', question: 'Summarize this resource.' }, { intent: 'grounded', question: 'What is the main point?' }] : capabilities?.suggestions ?? []).map((item) => <button key={item.intent + item.question} disabled={busy} onClick={() => { void send(item.question, item.intent) }} className="rounded-xl border border-border bg-card p-4 text-left text-sm font-medium transition hover:border-primary/40 hover:bg-primary-soft/30 disabled:opacity-50">{item.question}</button>)}</section>
    <form onSubmit={(event) => { event.preventDefault(); void send() }} className="rounded-2xl border border-border bg-card p-5 shadow-soft"><label htmlFor="assistant-question" className="text-sm font-semibold">Your question</label><textarea id="assistant-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={3} placeholder="Explain a concept from my lecture notes…" className="mt-3 w-full resize-y rounded-xl border border-input bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-primary" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send() } }} /><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Enter to send · Shift+Enter for a new line</p><div className="flex gap-2">{busy && <Button type="button" variant="ghost" onClick={() => { controller.current?.abort(); setBusy(false) }}>Cancel</Button>}<Button disabled={busy || !question.trim()}><Send aria-hidden="true" /> {busy ? 'Working…' : 'Ask EduVault'}</Button></div></div></form>
    {busy && <p role="status" className="text-sm text-muted-foreground">Checking authorized EduVault sources…</p>}{error && <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}</p>}
    {answer && <section ref={output} tabIndex={-1} aria-label="Assistant answer" className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7"><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">{answer.provider_used && <Sparkles className="size-4" aria-hidden="true" />}{answer.response_type.replace('_', ' ')}</p><p className="whitespace-pre-wrap break-words text-sm leading-7">{answer.answer}</p>
      {answer.facts.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{answer.facts.map((fact, index) => <article key={index} className="min-w-0 rounded-xl border border-border p-4"><h3 className="break-words text-sm font-semibold">{fact.url ? <Link to={fact.url} className="hover:text-primary">{fact.title}</Link> : fact.title}</h3><p className="mt-2 whitespace-pre-wrap break-words text-xs leading-6 text-muted-foreground">{fact.detail}</p></article>)}</div>}
      {answer.sources.length > 0 && <div><h3 className="text-sm font-semibold">Sources from EduVault</h3><ol className="mt-3 grid gap-3 sm:grid-cols-2">{answer.sources.map((source, index) => <li key={index} className="min-w-0 rounded-xl bg-muted/45 p-4">{source.url ? <Link to={source.url} className="break-words text-sm font-semibold text-primary hover:underline">[{index + 1}] {source.title}</Link> : <span className="break-words text-sm font-semibold">[{index + 1}] {source.title} · no longer available</span>}<p className="mt-1 break-words text-xs text-muted-foreground">{source.filename} {source.locator && `· ${source.locator}`}</p>{source.excerpt && <p className="mt-2 break-words text-xs leading-6 text-muted-foreground">{source.excerpt}</p>}</li>)}</ol></div>}
      {answer.provider_used && <p className="text-xs text-muted-foreground">{capabilities?.notice ?? 'AI-generated explanations may contain mistakes. Check the cited materials.'}</p>}
      {answer.follow_ups.length > 0 && <p className="text-xs text-muted-foreground">For a follow-up, include the topic in your next question. Previous answers are not sent to the provider.</p>}
    </section>}
    <AssistantHistory revision={historyRevision} onSelect={setAnswer} />
  </div>
}
