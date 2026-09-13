import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { openVideo, getPlaybackProgress, savePlaybackProgress } from '@/services/learning'
import type { ResourceFile } from '@/types/resource'

export function VideoPlayerDialog({ resourceId, file, onClose, onDownload }: { resourceId: number; file: ResourceFile; onClose: () => void; onDownload: (file: ResourceFile) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [resume, setResume] = useState(0)
  const lastSave = useRef(0)
  const started = useRef(false)
  const active = useRef(true)
  const snapshot = useRef({ position: 0, duration: 0 })
  const flight = useRef<Promise<unknown> | null>(null)
  const pending = useRef<{ ended: boolean } | null>(null)
  const flushPending = useRef<() => void>(() => {})
  const save = useCallback((force = false, ended = false) => {
    const player = video.current
    if (player) snapshot.current = { position: player.currentTime, duration: player.duration }
    if (!started.current) return
    if (flight.current) { if (force) pending.current = { ended: ended || !!pending.current?.ended }; return }
    if (!force && Date.now() - lastSave.current < 15000) return
    const { position, duration } = snapshot.current
    if (!Number.isFinite(position)) return
    lastSave.current = Date.now()
    flight.current = savePlaybackProgress(resourceId, file.id, position, duration, ended)
      .catch((cause: Error) => { started.current = false; pending.current = null; if (active.current) { setError(cause.message); video.current?.pause(); setUrl(null) } })
      .finally(() => { flight.current = null; flushPending.current() })
  }, [resourceId, file.id])
  flushPending.current = () => { const queued = pending.current; pending.current = null; if (queued) save(true, queued.ended) }

  useEffect(() => {
    active.current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    async function authorize(first: boolean) {
      try {
        const credential = await openVideo(resourceId, file.id)
        if (!active.current) return
        if (first) {
          const progress = await getPlaybackProgress(resourceId, file.id)
          if (!active.current) return
          setResume(progress?.last_position_seconds ?? 0)
          setUrl(credential.url)
        }
        timer = setTimeout(() => { void authorize(false) }, Math.max(10000, (credential.expiresIn - 30) * 1000))
      } catch (cause) {
        if (active.current) { video.current?.pause(); setUrl(null); setError((cause as Error).message) }
      }
    }
    void authorize(true)
    return () => { save(true); active.current = false; clearTimeout(timer) }
  }, [resourceId, file.id, save])

  return <ModalDialog open title={`Watch ${file.originalFilename}`} description="Private MP4 playback. Progress is personal; playback does not add download history." onClose={onClose} panelClassName="max-w-5xl"
    footer={<><Button variant="ghost" onClick={() => { save(true); onClose() }}>Close player</Button><Button variant="secondary" onClick={() => onDownload(file)}>Download file</Button></>}>
    {error && <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{error} Close and reopen to retry.</p>}
    {!error && !ready && <p role="status" className="p-4 text-sm text-muted-foreground">Loading secure video…</p>}
    {url && <video ref={video} src={url} crossOrigin="use-credentials" controls playsInline preload="metadata" aria-label={file.originalFilename} className="max-h-[65vh] w-full rounded-xl bg-black"
      onLoadedMetadata={() => { const player = video.current; if (player && Number.isFinite(player.duration)) player.currentTime = Math.min(resume, Math.max(0, player.duration - 1)); setReady(true) }}
      onPlay={() => { started.current = true; save(true) }} onTimeUpdate={() => save()} onPause={() => save(true)} onSeeked={() => save(true)} onEnded={() => save(true, true)}
      onError={() => { setError('Playback failed or authorization expired. Close and reopen to refresh access.'); setUrl(null) }} />}
    {ready && <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{resume > 0 ? `Resumed near ${Math.floor(resume)} seconds.` : 'Progress saves while you play.'} Completion is not proof of attendance.</p><Button size="sm" variant="secondary" onClick={() => { if (video.current) video.current.currentTime = 0; setResume(0); save(true) }}>Restart from beginning</Button></div>}
  </ModalDialog>
}
