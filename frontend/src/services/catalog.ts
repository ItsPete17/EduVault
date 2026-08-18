import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type { Category, Subject } from '@/types/resource'

type ApiCategory = {
  id: number
  name: string
  slug: string
  description: string | null
  created_at: string
}

type ApiSubject = {
  id: number
  name: string
  code: string
  description: string | null
  created_at: string
}

const mapCategory = (item: ApiCategory): Category => ({
  id: item.id,
  name: item.name,
  slug: item.slug,
  description: item.description,
  createdAt: item.created_at,
})

const mapSubject = (item: ApiSubject): Subject => ({
  id: item.id,
  name: item.name,
  code: item.code,
  description: item.description,
  createdAt: item.created_at,
})

export async function getCategories(): Promise<Category[]> {
  try {
    const response = await apiClient.get<ApiCategory[]>('/categories')
    return response.data.map(mapCategory)
  } catch (error) {
    throw toApiError(error, 'Unable to load categories.')
  }
}

export async function createCategory(input: { name: string; description?: string }): Promise<Category> {
  try {
    const response = await apiClient.post<ApiCategory>('/categories', input)
    return mapCategory(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to create the category.')
  }
}

export async function updateCategory(
  id: number,
  input: { name?: string; description?: string | null },
): Promise<Category> {
  try {
    const response = await apiClient.patch<ApiCategory>(`/categories/${id}`, input)
    return mapCategory(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to update the category.')
  }
}

export async function deleteCategory(id: number): Promise<void> {
  try {
    await apiClient.delete(`/categories/${id}`)
  } catch (error) {
    throw toApiError(error, 'Unable to delete the category.')
  }
}

export async function getSubjects(): Promise<Subject[]> {
  try {
    const response = await apiClient.get<ApiSubject[]>('/subjects')
    return response.data.map(mapSubject)
  } catch (error) {
    throw toApiError(error, 'Unable to load subjects.')
  }
}

export async function createSubject(input: {
  name: string
  code: string
  description?: string
}): Promise<Subject> {
  try {
    const response = await apiClient.post<ApiSubject>('/subjects', input)
    return mapSubject(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to create the subject.')
  }
}

export async function updateSubject(
  id: number,
  input: { name?: string; code?: string; description?: string | null },
): Promise<Subject> {
  try {
    const response = await apiClient.patch<ApiSubject>(`/subjects/${id}`, input)
    return mapSubject(response.data)
  } catch (error) {
    throw toApiError(error, 'Unable to update the subject.')
  }
}

export async function deleteSubject(id: number): Promise<void> {
  try {
    await apiClient.delete(`/subjects/${id}`)
  } catch (error) {
    throw toApiError(error, 'Unable to delete the subject.')
  }
}
