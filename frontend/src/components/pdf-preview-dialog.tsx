import { AlertCircle, Download, FileText, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { previewResourceFile } from '@/services/resource-files'
import type { ResourceFile } from '@/types/resource'

export function PdfPreviewDialog({
  resourceId,
  file,
  onClose,
  onDownload,
  downloading,
}: {
  resourceId: number
  file: ResourceFile | null
  onClose: () => void
  onDownload: (file: ResourceFile) => void
  downloading: boolean
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!file) return
    let active = true
    let objectUrl: string | null = null
    setPreviewUrl(null)
    setError(null)
    previewResourceFile(resourceId, file.id)
      .then((url) => {
        objectUrl = url
        if (active) setPreviewUrl(url)
        else URL.revokeObjectURL(url)
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [file, resourceId])

  return (
    <ModalDialog
      open={Boolean(file)}
      title={file ? `Preview ${file.originalFilename}` : 'PDF preview'}
      description="This temporary preview is delivered privately through your authenticated EduVault session."
      onClose={onClose}
      panelClassName="max-w-6xl"
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Close preview</Button>{file && <Button type="button" onClick={() => onDownload(file)} disabled={downloading}>{downloading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}{downloading ? 'Preparing…' : 'Download PDF'}</Button>}</>}
    >
      <div className="overflow-hidden rounded-xl border border-border bg-muted/35">
        {!previewUrl && !error && (
          <div className="flex h-[65vh] min-h-80 flex-col items-center justify-center gap-3 text-center" role="status">
            <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary"><LoaderCircle className="size-5 animate-spin" aria-hidden="true" /></span>
            <p className="text-sm font-semibold text-card-foreground">Loading secure PDF preview…</p>
          </div>
        )}
        {error && (
          <div className="flex h-[50vh] min-h-72 flex-col items-center justify-center px-6 text-center" role="alert">
            <span className="grid size-11 place-items-center rounded-xl bg-danger-soft text-danger"><AlertCircle className="size-5" aria-hidden="true" /></span>
            <p className="mt-4 text-sm font-semibold text-card-foreground">Preview unavailable</p>
            <p className="mt-2 max-w-md text-xs leading-5 text-muted-foreground">{error}</p>
          </div>
        )}
        {previewUrl && file && <iframe src={previewUrl} title={`PDF preview of ${file.originalFilename}`} className="h-[65vh] min-h-80 w-full bg-white" />}
      </div>
      <p className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground"><FileText className="size-3.5" aria-hidden="true" /> Previewing does not add an entry to Download History.</p>
    </ModalDialog>
  )
}
