import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { knowledgeStatus, type KnowledgeState } from '@/services/learning'

export function KnowledgeStatus({ resourceId, fileId }: { resourceId: number; fileId: number }) {
  const [state, setState] = useState<KnowledgeState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { let active = true; knowledgeStatus(resourceId, fileId).then((value) => { if (active) setState(value) }).catch(() => { if (active) setError('Index status unavailable.') }); return () => { active = false } }, [resourceId, fileId])
  async function retry() { setBusy(true); setError(''); try { setState(await knowledgeStatus(resourceId, fileId, true)) } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) } }
  return <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><span>Assistant index: {state?.status.replace('_', ' ') ?? 'loading'}</span>{state?.status === 'ready' && <span>{state.chunk_count} text chunks</span>}{state?.error_summary && <span>{state.error_summary}</span>}{error && <span role="alert">{error}</span>}{state?.status !== 'not_supported' && <Button size="sm" variant="ghost" disabled={busy} onClick={retry}>{busy ? 'Indexing…' : 'Reindex text'}</Button>}</div>
}
