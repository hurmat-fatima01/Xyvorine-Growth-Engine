import { env } from '../config/env.js'
import { AppError } from '../lib/AppError.js'
import { logger } from '../lib/logger.js'

const RETRYABLE_STATUS = new Set([502, 503, 504])

async function request(path, { method = 'GET', body, requestId, timeoutMs, retries } = {}) {
  const maxAttempts = 1 + (retries ?? (method === 'GET' ? 2 : 0))
  let lastError

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(new URL(path, env.AI_SERVICE_URL), {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': env.AI_SERVICE_KEY,
          ...(requestId && { 'X-Request-Id': requestId }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs ?? env.AI_SERVICE_TIMEOUT_MS),
      })

      if (RETRYABLE_STATUS.has(response.status) && attempt < maxAttempts) {
        lastError = new Error(`AI service responded with ${response.status}`)
      } else {
        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          logger.warn({ path, status: response.status, payload, requestId }, 'AI service error')
          throw new AppError(
            response.status >= 500 ? 502 : response.status,
            payload?.error?.code ?? 'AI_SERVICE_ERROR',
            payload?.error?.message ?? 'The AI service could not complete the request',
          )
        }
        return payload
      }
    } catch (err) {
      if (err instanceof AppError) throw err
      lastError = err
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** (attempt - 1)))
    }
  }

  logger.error({ err: lastError, path, requestId }, 'AI service unreachable')
  throw AppError.serviceUnavailable('The AI service is currently unavailable')
}

export const aiService = {
  request,
  // Authenticated endpoint, so a passing check also confirms the shared key matches.
  health: () => request('/v1/status', { timeoutMs: 3_000, retries: 0 }),
}
