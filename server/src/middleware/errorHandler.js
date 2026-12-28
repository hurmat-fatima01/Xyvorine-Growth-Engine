import mongoose from 'mongoose'
import { ZodError } from 'zod'
import { AppError } from '../lib/AppError.js'
import { recordRequestError } from '../services/errorLog.service.js'

function normalize(err) {
  if (err instanceof AppError) return err

  if (err instanceof ZodError) {
    return AppError.badRequest(
      'Validation failed',
      err.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    )
  }

  if (err instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for ${err.path}`)
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return AppError.badRequest(
      'Validation failed',
      Object.values(err.errors).map(({ path, message }) => ({ path, message })),
    )
  }

  if (err?.code === 11000) {
    return AppError.conflict(
      `${Object.keys(err.keyValue ?? {}).join(', ') || 'Record'} already exists`,
    )
  }

  if (err?.type === 'entity.parse.failed') return AppError.badRequest('Malformed JSON body')
  if (err?.type === 'entity.too.large')
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large')

  return null
}

// Express identifies error handlers by arity, so all four parameters are required.
export function errorHandler(err, req, res, _next) {
  const appError = normalize(err)

  if (!appError) {
    req.log.error({ err }, 'Unhandled error')
  } else if (appError.statusCode >= 500) {
    req.log.error({ err }, appError.message)
  }

  const error = appError ?? new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred')
  if (error.statusCode >= 500) recordRequestError(req, error, err)

  res.status(error.statusCode).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.details && { details: error.details }),
      requestId: req.id,
    },
  })
}
