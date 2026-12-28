import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  sessionCookieOptions,
  signSessionToken,
} from '../lib/tokens.js'
import * as authService from '../services/auth.service.js'

function startSession(res, user) {
  res.cookie(SESSION_COOKIE, signSessionToken(user), {
    ...sessionCookieOptions(),
    maxAge: SESSION_TTL_MS,
  })
}

export async function register(req, res) {
  const user = await authService.registerUser(req.body)
  startSession(res, user)
  req.log.info({ userId: user.id }, 'User registered')
  res.status(201).json({ data: { user } })
}

export async function login(req, res) {
  const user = await authService.authenticateUser(req.body)
  startSession(res, user)
  res.json({ data: { user } })
}

export function logout(req, res) {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions())
  res.status(204).end()
}

export function me(req, res) {
  res.json({ data: { user: req.user } })
}
