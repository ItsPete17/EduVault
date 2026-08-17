export type UserRole = 'student' | 'lecturer' | 'admin'

export type AuthUser = {
  id: number
  fullName: string
  email: string
  role: UserRole
  isActive: boolean
}

export type RegisterInput = {
  fullName: string
  email: string
  password: string
}

