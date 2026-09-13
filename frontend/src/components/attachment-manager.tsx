import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileArchive,
  FileText,
  FileVideo,
  LoaderCircle,
  Presentation,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react'
import {
  useEffect,
  lazy,
  Suspense,
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { Link, useLocation } from 'react-router-dom'

import { PdfPreviewDialog } from '@/components/pdf-preview-dialog'
import { KnowledgeStatus } from '@/components/knowledge-status'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { cn } from '@/lib/utils'
import {
  deleteResourceFile,
  downloadResourceFile,
  getResourceFilePolicy,
  getResourceFiles,
  uploadResourceFile,
} from '@/services/resource-files'
import type {
  LearningResource,
  ResourceFile,
  ResourceFilePolicy,
} from '@/types/resource'


const VideoPlayerDialog = lazy(() => import('@/components/video-player-dialog').then((module) => ({ default: module.VideoPlayerDialog })))

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = units[0]
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024
    unit = units[index]
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`
}

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric',
}).format(new Date(value))

function FileTypeIcon({ extension }: { extension: string }) {
  if (extension === 'zip') return <FileArchive aria-hidden="true" />
  if (extension === 'mp4') return <FileVideo aria-hidden="true" />
  if (extension === 'ppt' || extension === 'pptx') return <Presentation aria-hidden="true" />
  return <FileText aria-hidden="true" />
}

export function AttachmentManager({
  resource,
  canManage,
  onResourceChanged,
}: {
  resource: LearningResource
  canManage: boolean
  onResourceChanged?: () => void
}) {
  const { user } = useAuth()
  const location = useLocation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<ResourceFile[]>([])
  const [policy, setPolicy] = useState<ResourceFilePolicy | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [previewFile, setPreviewFile] = useState<ResourceFile | null>(null)
  const [videoFile, setVideoFile] = useState<ResourceFile | null>(null)
  const closeVideo = useCallback(() => setVideoFile(null), [])
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [refresh, setRefresh] = useState(0)
  const closePreview = useCallback(() => setPreviewFile(null), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    Promise.all([getResourceFiles(resource.id), getResourceFilePolicy()])
      .then(([resourceFiles, uploadPolicy]) => {
        if (!active) return
        setFiles(resourceFiles)
        setPolicy(uploadPolicy)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refresh, resource.id])

  const chooseFile = (nextFile: File | undefined) => {
    setError(null)
    setNotice(null)
    if (!nextFile) return
    const extension = nextFile.name.split('.').pop()?.toLowerCase() ?? ''
    if (policy && !policy.allowedExtensions.includes(extension)) {
      setSelectedFile(null)
      setError('File type is not supported.')
      return
    }
    if (policy && nextFile.size > policy.maxUploadSizeBytes) {
      setSelectedFile(null)
      setError(`File exceeds the ${policy.maxUploadSizeMb} MB upload limit.`)
      return
    }
    setSelectedFile(nextFile)
  }

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFile(event.target.files?.[0])
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (!uploading) chooseFile(event.dataTransfer.files?.[0])
  }

  const clearSelection = () => {
    setSelectedFile(null)
    setProgress(0)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setUploading(true)
    setProgress(0)
    setError(null)
    setNotice(null)
    try {
      await uploadResourceFile(resource.id, selectedFile, setProgress)
      const reviewNotice = resource.status === 'approved' || resource.status === 'rejected'
        ? ' Attachment changes returned this resource to pending review.'
        : ''
      setNotice(`“${selectedFile.name}” was uploaded.${reviewNotice}`)
      clearSelection()
      setRefresh((value) => value + 1)
      onResourceChanged?.()
    } catch (requestError) {
      setError((requestError as Error).message)
    } finally {
      setUploading(false)
    }
  }

  const handleDownload = async (attachment: ResourceFile) => {
    setDownloadingId(attachment.id)
    setError(null)
    try {
      await downloadResourceFile(resource.id, attachment)
      setNotice(`Download started for “${attachment.originalFilename}” and was added to your history.`)
    } catch (requestError) {
      setError((requestError as Error).message)
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDelete = async (attachment: ResourceFile) => {
    setDeletingId(attachment.id)
    setError(null)
    setNotice(null)
    try {
      await deleteResourceFile(resource.id, attachment.id)
      const reviewNotice = resource.status === 'approved' || resource.status === 'rejected'
        ? ' The resource returned to pending review.'
        : ''
      setNotice(`“${attachment.originalFilename}” was deleted.${reviewNotice}`)
      setConfirmDeleteId(null)
      setRefresh((value) => value + 1)
      onResourceChanged?.()
    } catch (requestError) {
      setError((requestError as Error).message)
    } finally {
      setDeletingId(null)
    }
  }

  const isOwner = user?.id === resource.uploader.id
  const canDownload = Boolean(user && (
    user.role === 'admin'
    || resource.status === 'approved'
    || (user.role === 'lecturer' && isOwner && ['pending', 'rejected'].includes(resource.status))
  ))
  const accept = policy?.allowedExtensions.map((extension) => `.${extension}`).join(',')

  return (
    <>
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7" aria-labelledby="attachments-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Private file delivery</p>
          <h3 id="attachments-heading" className="mt-2 text-xl font-bold tracking-[-0.025em] text-card-foreground">Learning materials</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Attachments are stored privately and every download is authorized by EduVault.
          </p>
        </div>
        <span className="w-fit rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
          {files.length} {files.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {notice && (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success" role="status">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{notice}</p>
        </div>
      )}
      {error && (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {canManage && (
        <div className="mt-6">
          <div
            className={cn(
              'rounded-xl border border-dashed p-5 text-center transition sm:p-7',
              dragging ? 'border-primary bg-primary-soft/65' : 'border-input bg-muted/30',
            )}
            onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <span className="mx-auto grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
              <UploadCloud className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-card-foreground">Drop one learning material here</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {policy
                ? `${policy.allowedExtensions.map((item) => item.toUpperCase()).join(', ')} · up to ${policy.maxUploadSizeMb} MB`
                : 'Loading the secure upload policy…'}
            </p>
            <input ref={inputRef} type="file" aria-label="Choose attachment" className="sr-only" accept={accept} onChange={handleInput} disabled={uploading || !policy} />
            <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={() => inputRef.current?.click()} disabled={uploading || !policy}>
              Browse files
            </Button>
          </div>

          {selectedFile && (
            <div className="mt-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary [&_svg]:size-4">
                  <FileTypeIcon extension={selectedFile.name.split('.').pop()?.toLowerCase() ?? ''} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-card-foreground">{selectedFile.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatSize(selectedFile.size)} · ready to upload</p>
                </div>
                {!uploading && <button type="button" onClick={clearSelection} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Remove selected file"><X className="size-4" aria-hidden="true" /></button>}
              </div>
              {uploading && (
                <div className="mt-4" aria-label={`Upload progress ${progress}%`}>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} /></div>
                  <p className="mt-2 text-right text-[11px] font-semibold text-muted-foreground">{progress}%</p>
                </div>
              )}
              <div className="mt-4 flex justify-end">
                <Button type="button" size="sm" onClick={handleUpload} disabled={uploading}>
                  {uploading ? <><LoaderCircle className="animate-spin" aria-hidden="true" /> Uploading…</> : <><UploadCloud aria-hidden="true" /> Upload attachment</>}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 border-t border-border pt-5">
        {loading ? (
          <div className="space-y-3" aria-label="Loading attachments">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        ) : files.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/25 px-5 py-8 text-center">
            <Archive className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-card-foreground">No learning materials attached yet</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{canManage ? 'Use the secure upload area above to add the first file.' : 'The lecturer has not published an attachment for this resource.'}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {files.map((attachment) => (
              <div key={attachment.id} className="rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary [&_svg]:size-5"><FileTypeIcon extension={attachment.extension} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-card-foreground" title={attachment.originalFilename}>{attachment.originalFilename}</p>
                    <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{attachment.extension} · {formatSize(attachment.fileSize)} · {formatDate(attachment.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {canDownload ? (
                      <>
                        {attachment.extension === 'pdf' && <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewFile(attachment)}><Eye aria-hidden="true" /> Preview</Button>}
                        {attachment.extension === 'mp4' && <Button type="button" variant="secondary" size="sm" onClick={() => setVideoFile(attachment)}><FileVideo aria-hidden="true" /> Watch</Button>}
                        <Button type="button" variant="secondary" size="sm" onClick={() => handleDownload(attachment)} disabled={downloadingId === attachment.id}>
                          {downloadingId === attachment.id ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
                          {downloadingId === attachment.id ? 'Preparing…' : 'Download'}
                        </Button>
                      </>
                    ) : !user && resource.status === 'approved' ? (
                      <Button asChild variant="secondary" size="sm"><Link to="/login" state={{ from: location.pathname }}>{attachment.extension === 'pdf' ? <Eye aria-hidden="true" /> : <Download aria-hidden="true" />} {attachment.extension === 'pdf' ? 'Sign in to preview or download' : 'Sign in to download'}</Link></Button>
                    ) : (
                      <span className="inline-flex h-8 items-center rounded-md bg-muted px-3 text-xs font-semibold text-muted-foreground">Download unavailable</span>
                    )}
                    {canManage && confirmDeleteId !== attachment.id && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteId(attachment.id)}><Trash2 aria-hidden="true" /> Delete</Button>
                    )}
                  </div>
                </div>
                {canManage && <KnowledgeStatus resourceId={resource.id} fileId={attachment.id} />}
                {canDownload && ['pdf', 'docx', 'pptx'].includes(attachment.extension) && resource.status === 'approved' && <Link className="mt-3 inline-block text-xs font-semibold text-primary hover:underline" to={`/assistant?resourceId=${resource.id}`}>Ask about this resource</Link>}
                {confirmDeleteId === attachment.id && (
                  <div className="mt-3 flex flex-col justify-between gap-3 rounded-lg border border-warning/20 bg-warning-soft p-3 sm:flex-row sm:items-center">
                    <p className="text-xs leading-5 text-warning">Delete this attachment permanently? Reviewed resources return to pending.</p>
                    <div className="flex gap-2">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteId(null)} disabled={deletingId === attachment.id}>Cancel</Button>
                      <Button type="button" size="sm" onClick={() => handleDelete(attachment)} disabled={deletingId === attachment.id}>
                        {deletingId === attachment.id ? 'Deleting…' : 'Delete file'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
    {videoFile && <Suspense fallback={<p role="status">Opening video player…</p>}><VideoPlayerDialog key={videoFile.id} resourceId={resource.id} file={videoFile} onClose={closeVideo} onDownload={handleDownload} /></Suspense>}
    <PdfPreviewDialog
      resourceId={resource.id}
      file={previewFile}
      onClose={closePreview}
      onDownload={handleDownload}
      downloading={previewFile ? downloadingId === previewFile.id : false}
    />
    </>
  )
}
