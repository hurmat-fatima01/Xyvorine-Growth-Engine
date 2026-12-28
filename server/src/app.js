import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { requestLogger } from './middleware/requestLogger.js'
import routes from './routes/index.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  if (env.isProduction) app.set('trust proxy', 1)

  app.use(requestLogger)
  app.use(helmet())
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }))
  // JSON only: browsers cannot send cross-site JSON without a CORS preflight, which limits CSRF exposure.
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => env.isTest,
    }),
  )

  app.use('/api', routes)

  app.use(notFound)
  app.use(errorHandler)

  return app
}
