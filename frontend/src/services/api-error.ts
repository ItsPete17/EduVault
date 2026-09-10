import axios from 'axios'

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function toApiError(error: unknown, fallback: string): ApiError {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (error.response && error.response.status >= 500) return new ApiError('The server could not complete this request. Please try again.', error.response.status)
    if (typeof detail === 'string') return new ApiError(detail, error.response?.status)
    if (error.response?.status === 422) {
      return new ApiError('Please check the information you entered.', 422)
    }
    if (!error.response) return new ApiError('The API is unavailable. Check that the backend is running.')
    return new ApiError(fallback, error.response.status)
  }
  return new ApiError(fallback)
}
