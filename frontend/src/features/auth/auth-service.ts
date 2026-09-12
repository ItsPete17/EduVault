import axios from 'axios'

import { apiClient } from '@/services/api'
import type { AuthUser, RegisterInput, UserRole } from '@/types/auth'

type ApiUser = {
  id: number
  full_name: string
  email: string
  role: UserRole
  is_active: boolean
}

type TokenResponse = {
  access_token: string
  token_type: 'bearer'
  expires_in: number
}

export class AuthenticationError extends Error {
  readonly code: 'invalid_credentials' | 'verification_required' | 'duplicate_email' | 'validation' | 'rate_limited' | 'unavailable'

  constructor(message: string, code: AuthenticationError['code']) {
    super(message)
    this.name = 'AuthenticationError'
    this.code = code
  }
}

function mapUser(user: ApiUser): AuthUser {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    isActive: user.is_active,
  }
}

function toAuthenticationError(error: unknown, fallback: string): AuthenticationError {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 403 && error.response?.data?.detail?.code === 'verification_required') {
      return new AuthenticationError('Verify your email before signing in. You can request a new verification link below.', 'verification_required')
    }
    if (error.response?.status === 401) {
      return new AuthenticationError('Invalid email or password.', 'invalid_credentials')
    }
    if (error.response?.status === 409) {
      return new AuthenticationError('Unable to create an account with these details.', 'duplicate_email')
    }
    if (error.response?.status === 429) {
      return new AuthenticationError('Too many attempts. Please wait a moment and try again.', 'rate_limited')
    }
    if (error.response?.status === 422) {
      return new AuthenticationError('Please check the information you entered.', 'validation')
    }
  }
  return new AuthenticationError(fallback, 'unavailable')
}

export async function requestAccessToken(email: string, password: string, remember = false): Promise<TokenResponse> {
  const form = new URLSearchParams({ username: email.trim(), password, remember_me: String(remember) })
  try {
    const response = await apiClient.post<TokenResponse>('/auth/login', form, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    return response.data
  } catch (error) {
    throw toAuthenticationError(error, 'Unable to sign in right now. Please try again.')
  }
}

export async function getCurrentUser(): Promise<AuthUser> {
  try {
    const response = await apiClient.get<ApiUser>('/auth/me')
    return mapUser(response.data)
  } catch (error) {
    throw toAuthenticationError(error, 'Your session could not be verified.')
  }
}

export async function registerAccount(input: RegisterInput): Promise<AuthUser> {
  try {
    const response = await apiClient.post<ApiUser>('/auth/register', {
      full_name: input.fullName.trim(),
      email: input.email.trim(),
      password: input.password,
    })
    return mapUser(response.data)
  } catch (error) {
    throw toAuthenticationError(error, 'Unable to create your account right now. Please try again.')
  }
}
