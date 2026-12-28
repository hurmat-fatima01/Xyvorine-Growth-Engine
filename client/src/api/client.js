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

// Auth endpoints report their own 401s (wrong password, no session yet).
const AUTH_PATHS = /^\/auth\//
let unauthorizedHandler = null

/** Called when a signed-in request is rejected because the session ended. */
export function onUnauthorized(handler) {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null
  }
}

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const body = error.response?.data?.error
    if (error.response?.status === 401 && !AUTH_PATHS.test(error.config?.url ?? '')) {
      unauthorizedHandler?.(body?.message)
    }
    return Promise.reject(
      new ApiError(body?.message || error.message || 'Request failed', {
        status: error.response?.status,
        code: body?.code,
        details: body?.details,
      }),
    )
  },
)
