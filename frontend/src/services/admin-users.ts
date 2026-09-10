import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'
import type { UserRole } from '@/types/auth'

export type AdminAccount = {
  id: number
  fullName: string
  email: string
  role: UserRole
  isActive: boolean
  createdAt: string
  updatedAt: string
  ownedResourceCount: number
}
type ApiAccount = {
  id: number; full_name: string; email: string; role: UserRole; is_active: boolean
  created_at: string; updated_at: string; owned_resource_count: number
}
export type AccountPage = { items: AdminAccount[]; total: number; page: number; size: number; pages: number }
export type AccountQuery = { search?: string; role?: UserRole; isActive?: boolean; page?: number; size?: number; sort?: 'newest' | 'name' }
const mapAccount = (item: ApiAccount): AdminAccount => ({
  id: item.id, fullName: item.full_name, email: item.email, role: item.role,
  isActive: item.is_active, createdAt: item.created_at, updatedAt: item.updated_at,
  ownedResourceCount: item.owned_resource_count,
})

export async function getAdminUsers(query: AccountQuery): Promise<AccountPage> {
  try {
    const { isActive, ...params } = query
    const { data } = await apiClient.get<Omit<AccountPage, 'items'> & { items: ApiAccount[] }>('/admin/users', { params: { ...params, is_active: isActive } })
    return { ...data, items: data.items.map(mapAccount) }
  } catch (error) { throw toApiError(error, 'Accounts could not be loaded.') }
}

export async function getAdminUser(id: number): Promise<AdminAccount> {
  try { return mapAccount((await apiClient.get<ApiAccount>(`/admin/users/${id}`)).data) }
  catch (error) { throw toApiError(error, 'This account could not be loaded.') }
}

export async function updateAdminUser(id: number, input: { role?: 'student' | 'lecturer'; isActive?: boolean }): Promise<AdminAccount> {
  try {
    return mapAccount((await apiClient.patch<ApiAccount>(`/admin/users/${id}`, { role: input.role, is_active: input.isActive })).data)
  } catch (error) { throw toApiError(error, 'This account could not be updated.') }
}
