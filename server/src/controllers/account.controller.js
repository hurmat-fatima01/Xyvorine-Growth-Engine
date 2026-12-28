import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  sessionCookieOptions,
  signSessionToken,
} from '../lib/tokens.js'
import * as authService from '../services/auth.service.js'

export async function updateAccount(req, res) {
  req.user.name = req.body.name
  await req.user.save()
  res.json({ data: { user: req.user } })
}

export async function changePassword(req, res) {
  const user = await authService.changePassword(req.user.id, req.body)

  // Other sessions are invalidated by passwordChangedAt; keep the current one signed in.
  res.cookie(SESSION_COOKIE, signSessionToken(user), {
    ...sessionCookieOptions(),
    maxAge: SESSION_TTL_MS,
  })
  res.status(204).end()
}
