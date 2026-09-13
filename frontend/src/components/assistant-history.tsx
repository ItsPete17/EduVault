import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { deleteAssistantAnswer, recentAssistantAnswers, type AssistantAnswer, type AssistantHistoryItem } from '@/services/learning'

export function AssistantHistory({ revision, onSelect }: { revision: number; onSelect: (answer: AssistantAnswer) => void }) {
  const [rows, setRows] = useState<AssistantHistoryItem[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    recentAssistantAnswers().then((items) => { if (active) { setRows(items); setError('') } })
      .catch((cause: Error) => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [revision])
  async function remove(id: number) {
    try { await deleteAssistantAnswer(id); setRows((items) => items.filter((item) => item.id !== id)) }
    catch (cause) { setError((cause as Error).message) }
  }
  return <section className="space-y-3 rounded-2xl border border-border bg-card p-5" aria-label="Recent answers">
    <h3 className="font-semibold">Your recent answers</h3>
    <p className="text-xs leading-6 text-muted-foreground">Only your last 20 answers are kept. These are historical snapshots, not current facts. Links are checked against current access when this list loads. Previous answers are never sent to the AI provider.</p>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {!rows.length && !error && <p className="text-sm text-muted-foreground">No saved answers yet.</p>}
    <ul className="space-y-2">{rows.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
      <button className="min-w-0 break-words text-left text-sm font-medium hover:text-primary" onClick={() => onSelect(item.response)}>{item.question}<span className="mt-1 block text-xs font-normal text-muted-foreground">{new Date(item.created_at).toLocaleString()}</span></button>
      <Button size="sm" variant="ghost" onClick={() => { void remove(item.id) }} aria-label={`Delete saved answer: ${item.question}`}>Delete</Button>
    </li>)}</ul>
  </section>
}
