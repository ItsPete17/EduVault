import { HttpException } from '@nestjs/common';

export class ApiError extends HttpException {
  constructor(status: number, detail: string | object[] | Record<string, string>, readonly headers: Record<string, string> = {}) {
    super({ detail }, status);
  }
}
export const notFound = (detail = 'Resource not found') => new ApiError(404, detail);
export const conflict = (detail: string) => new ApiError(409, detail);
export const forbidden = (detail = 'You do not have permission to perform this action') => new ApiError(403, detail);
export const unauthenticated = () => new ApiError(401, 'Could not validate credentials', { 'WWW-Authenticate': 'Bearer' });
