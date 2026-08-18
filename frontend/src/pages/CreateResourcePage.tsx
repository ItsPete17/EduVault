import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { ResourceMetadataForm } from '@/components/resource-metadata-form'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { createResource } from '@/services/resources'
import type { ResourceInput } from '@/types/resource'

export function CreateResourcePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (input: ResourceInput) => {
    setError(null)
    try {
      const resource = await createResource(input)
      navigate(`/resources/${resource.id}`, {
        replace: true,
        state: { message: 'Resource metadata created. Add learning materials below to complete the submission.' },
      })
    } catch (requestError) {
      setError((requestError as Error).message)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2"><Link to={user?.role === 'lecturer' ? '/my-resources' : '/dashboard'}><ArrowLeft aria-hidden="true" /> Back to {user?.role === 'lecturer' ? 'my resources' : 'dashboard'}</Link></Button>
        <p className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-primary">New metadata record</p>
        <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">Create a learning resource</h2>
        <p className="mt-2 text-sm text-muted-foreground">The backend assigns you as the uploader and starts this resource in pending review.</p>
      </div>
      <ResourceMetadataForm submitLabel="Create resource" error={error} onSubmit={handleSubmit} />
    </div>
  )
}
