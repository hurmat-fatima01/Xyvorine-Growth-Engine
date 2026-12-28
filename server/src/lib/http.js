const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504])

export class HttpError extends Error {
  constructor(message, { status, body } = {}) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.body = body
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function fetchJson(
  url,
  { method = 'GET', body, headers, timeoutMs = 30_000, retries = 2 } = {},
) {
  let lastError

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(500 * 2 ** (attempt - 1))

    let response
    try {
      response = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      lastError = err
      continue
    }

    if (response.ok) return response.json()

    const text = await response.text().catch(() => '')
    lastError = new HttpError(`${method} ${new URL(url).host} responded with ${response.status}`, {
      status: response.status,
      body: text.slice(0, 500),
    })
    if (!RETRYABLE_STATUS.has(response.status)) break
  }

  throw lastError
}
