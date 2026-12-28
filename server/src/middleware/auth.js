import { AppError } from '../lib/AppError.js'
import { SESSION_COOKIE, verifySessionToken } from '../lib/tokens.js'
import { User } from '../models/User.js'

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) throw AppError.unauthorized()

  let payload
  try {
    payload = verifySessionToken(token)
  } catch {
    throw AppError.unauthorized('Your session has expired. Please sign in again.')
  }

  const user = await User.findById(payload.sub).select('+passwordChangedAt')
  if (!user) throw AppError.unauthorized()
  if (user.disabledAt) throw AppError.unauthorized('This account has been disabled.')

  // Sessions issued before a password change are no longer valid.
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw AppError.unauthorized('Your session has expired. Please sign in again.')
  }

  req.user = user
  next()
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw AppError.unauthorized()
    if (!roles.includes(req.user.role)) throw AppError.forbidden()
    next()
  }
}
