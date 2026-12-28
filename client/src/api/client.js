import axios from 'axios'

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  timeout: 30_000,
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const body = error.response?.data?.error
    return Promise.reject(
      new ApiError(body?.message || error.message || 'Request failed', {
        status: error.response?.status,
        code: body?.code,
        details: body?.details,
      }),
    )
  },
)
