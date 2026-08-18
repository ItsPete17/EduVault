import { AlertCircle, ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AttachmentManager } from '@/components/attachment-manager'
import { ResourceMetadataForm } from '@/components/resource-metadata-form'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/auth-context'
import { getResource, updateResource } from '@/services/resources'
import type { LearningResource, ResourceInput } from '@/types/resource'

export function EditResourcePage() {
  const { resourceId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const id = Number(resourceId)
  const [resource, setResource] = useState<LearningResource | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) {
      setError('Resource not found.')
      setLoading(false)
      return
    }
    let active = true
    getResource(id)
      .then((item) => {
        if (!active) return
        if (user?.role !== 'admin' && item.uploader.id !== user?.id) {
          setError('You do not have permission to edit this resource.')
        } else if (user?.role !== 'admin' && item.status === 'archived') {
          setError('Archived resources cannot be edited or restored by lecturers.')
        } else {
          setResource(item)
        }
      })
      .catch((requestError: Error) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id, user])

  const handleSubmit = async (input: ResourceInput) => {
    setError(null)
    try {
      const updated = await updateResource(id, input)
      navigate(`/resources/${updated.id}`, {
        replace: true,
        state: { message: 'Resource metadata updated successfully.' },
      })
    } catch (requestError) {
      setError((requestError as Error).message)
    }
  }

  if (loading) return <Skeleton className="h-[560px] rounded-xl" />

  if (!resource) {
    return (
      <div className="flex min-h-96 flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
        <span className="grid size-12 place-items-center rounded-xl bg-danger-soft text-danger"><AlertCircle className="size-5" aria-hidden="true" /></span>
        <h2 className="mt-4 text-lg font-semibold text-card-foreground">Resource cannot be edited</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{error}</p>
        <Button asChild variant="secondary" className="mt-5"><Link to={user?.role === 'lecturer' ? '/my-resources' : '/library'}>Return to resources</Link></Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2"><Link to={`/resources/${resource.id}`}><ArrowLeft aria-hidden="true" /> Back to resource</Link></Button>
        <p className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-primary">Resource management</p>
        <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Edit resource metadata</h2>
        <p className="mt-2 text-sm text-muted-foreground">Protected ownership, status, and approval fields are managed only by the backend.</p>
      </div>
      <ResourceMetadataForm resource={resource} submitLabel="Save changes" error={error} onSubmit={handleSubmit} />
      <AttachmentManager
        resource={resource}
        canManage={resource.status !== 'archived'}
        onResourceChanged={() => {
          getResource(id).then(setResource).catch((requestError: Error) => setError(requestError.message))
        }}
      />
    </div>
  )
}
