import { logger } from '../lib/logger.js'
import { ErrorEvent } from '../models/ErrorEvent.js'

const MAX_MESSAGE = 500
const MAX_STACK = 4000

/** Stores a server error for the admin error log. Never throws and is not awaited by callers. */
export function recordRequestError(req, appError, err) {
  ErrorEvent.create({
    requestId: req.id,
    method: req.method,
    // Query strings can carry search terms; the path is enough to find the route.
    path: req.originalUrl?.split('?')[0],
    status: appError.statusCode,
    code: appError.code,
    message: (err?.message || appError.message)?.slice(0, MAX_MESSAGE),
    stack: err?.stack?.slice(0, MAX_STACK),
    user: req.user?._id,
  }).catch((recordErr) => logger.warn({ err: recordErr }, 'Failed to record request error'))
}
