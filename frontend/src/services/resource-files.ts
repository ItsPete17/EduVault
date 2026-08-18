import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type { ResourceFile, ResourceFilePolicy } from '@/types/resource'


type ApiResourceFile = {
  id: number
  original_filename: string
  mime_type: string
  extension: string
  file_size: number
  created_at: string
}

type ApiResourceFilePolicy = {
  allowed_extensions: string[]
  max_upload_size_bytes: number
  max_upload_size_mb: number
}

const mapFile = (item: ApiResourceFile): ResourceFile => ({
  id: item.id,
  originalFilename: item.original_filename,
  mimeType: item.mime_type,
  extension: item.extension,
  fileSize: item.file_size,
  createdAt: item.created_at,
})

export async function getResourceFilePolicy(): Promise<ResourceFilePolicy> {
  try {
    const response = await apiClient.get<ApiResourceFilePolicy>('/resources/file-policy')
    return {
      allowedExtensions: response.data.allowed_extensions,
      maxUploadSizeBytes: response.data.max_upload_size_bytes,
      maxUploadSizeMb: response.data.max_upload_size_mb,
    }
  } catch (error) {
    throw toApiError(error, 'Unable to load the attachment policy.')
  }
}

export async function getResourceFiles(resourceId: number): Promise<ResourceFile[]> {
  try {
    const response = await apiClient.get<ApiResourceFile[]>(`/resources/${resourceId}/files`)
    return response.data.map(mapFile)
  } catch (error) {
    throw toApiError(error, 'Unable to load attachments.')
  }
}

export async function uploadResourceFile(
  resourceId: number,
  file: File,
  onProgress: (percentage: number) => void,
): Promise<ResourceFile> {
  const body = new FormData()
  body.append('file', file)
  try {
    const response = await apiClient.post<ApiResourceFile>(`/resources/${resourceId}/files`, body, {
      timeout: 0,
      onUploadProgress: (event) => {
        const total = event.total || file.size
        onProgress(total > 0 ? Math.min(100, Math.round((event.loaded / total) * 100)) : 0)
      },
    })
    return mapFile(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to upload this attachment.')
  }
}

export async function downloadResourceFile(resourceId: number, file: ResourceFile): Promise<void> {
  try {
    const response = await apiClient.get<Blob>(
      `/resources/${resourceId}/files/${file.id}/download`,
      { responseType: 'blob', timeout: 0 },
    )
    const objectUrl = URL.createObjectURL(response.data)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = file.originalFilename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(objectUrl)
  } catch (error) {
    throw toApiError(error, 'Unable to download this attachment.')
  }
}

export async function previewResourceFile(
  resourceId: number,
  fileId: number,
): Promise<string> {
  try {
    const response = await apiClient.get<Blob>(
      `/resources/${resourceId}/files/${fileId}/preview`,
      { responseType: 'blob', timeout: 0 },
    )
    const pdf = response.data.type === 'application/pdf'
      ? response.data
      : new Blob([response.data], { type: 'application/pdf' })
    return URL.createObjectURL(pdf)
  } catch (error) {
    throw toApiError(error, 'This PDF is not available for preview.')
  }
}

export async function deleteResourceFile(resourceId: number, fileId: number): Promise<void> {
  try {
    await apiClient.delete(`/resources/${resourceId}/files/${fileId}`)
  } catch (error) {
    throw toApiError(error, 'Unable to delete this attachment.')
  }
}
