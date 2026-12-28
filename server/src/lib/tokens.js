import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

const ISSUER = 'xyvorine-api'
const AUDIENCE = 'xyvorine-web'

export const SESSION_COOKIE = 'xy_session'
export const SESSION_TTL_MS = env.JWT_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000

export function signSessionToken(user) {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.id,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: `${env.JWT_EXPIRES_IN_DAYS}d`,
    algorithm: 'HS256',
  })
}

export function verifySessionToken(token) {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ['HS256'],
  })
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
  }
}
