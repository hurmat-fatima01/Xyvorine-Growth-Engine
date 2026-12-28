import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { env } from '../config/env.js'
import * as auth from '../controllers/auth.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { loginSchema, registerSchema } from '../validators/auth.schemas.js'

const router = Router()

const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => env.isTest,
  message: {
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please try again later.' },
  },
})

router.post('/register', credentialLimiter, validateBody(registerSchema), auth.register)
router.post('/login', credentialLimiter, validateBody(loginSchema), auth.login)
router.post('/logout', auth.logout)
router.get('/me', requireAuth, auth.me)

export default router
