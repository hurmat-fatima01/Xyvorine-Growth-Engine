import { randomUUID } from 'node:crypto'
import pinoHttp from 'pino-http'
import { logger } from '../lib/logger.js'

const REQUEST_ID_PATTERN = /^[\w-]{8,64}$/

export const requestLogger = pinoHttp({
  logger,
  genReqId(req, res) {
    const incoming = req.headers['x-request-id']
    const id =
      typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID()
    res.setHeader('X-Request-Id', id)
    return id
  },
  customLogLevel(req, res, err) {
    if (err || res.statusCode >= 500) return 'error'
    if (res.statusCode >= 400) return 'warn'
    return 'info'
  },
  // Health checks and the web app's static files would drown out API requests.
  autoLogging: { ignore: (req) => req.url === '/api/health' || !req.url.startsWith('/api') },
})
