export class ApiError extends Error {
  constructor(message, status = 0, fields = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
  }
}
export const invalid = message => new ApiError(message, 400)
export const missing = message => new ApiError(message, 404)
export const conflict = message => new ApiError(message, 409)
