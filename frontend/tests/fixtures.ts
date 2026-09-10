import { vi } from 'vitest'
import type { AuthContextValue } from '@/features/auth/auth-context'
import type { AdminAccount } from '@/services/admin-users'
import type { LearningResource, DownloadHistoryItem, ResourceFile } from '@/types/resource'

export const account: AdminAccount = {
  id: 1, fullName: 'Taylor Student', email: 'taylor@example.edu', role: 'student', isActive: true,
  createdAt: '2026-09-11T00:00:00Z', updatedAt: '2026-09-11T00:00:00Z', ownedResourceCount: 0,
}
export const resource: LearningResource = {
  id: 1, title: 'Database Notes', description: 'Learning resource', status: 'approved', rejectionReason: null,
  category: { id: 1, name: 'Notes', slug: 'notes' }, subject: { id: 1, name: 'Databases', code: 'DB101' },
  uploader: { id: 2, fullName: 'Lecturer' }, createdAt: account.createdAt, updatedAt: account.updatedAt,
}
export const file: ResourceFile = { id: 1, originalFilename: 'notes.pdf', mimeType: 'application/pdf', extension: 'pdf', fileSize: 128, createdAt: account.createdAt }
export const history: DownloadHistoryItem = {
  id: 1, downloadedAt: account.createdAt, available: false, resource: null, file: null,
  snapshot: { resourceTitle: 'Original approved title', categoryName: 'Notes', subjectName: 'Databases', subjectCode: 'DB101', originalFilename: 'notes.pdf', extension: 'pdf', fileSize: 128 },
}
export function auth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return { status: 'authenticated', user: account, login: vi.fn().mockResolvedValue(account), register: vi.fn().mockResolvedValue(account), logout: vi.fn(), ...overrides }
}
