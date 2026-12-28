import path from 'node:path'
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

/**
 * Serves the built web app, so the site and its API share one origin and the session cookie needs
 * no cross-site settings. File names under assets/ change with every build and can be cached for
 * good; index.html is always revalidated so a deployment reaches open tabs on their next load.
 */
function serveClient(app, dist) {
  app.use(
    express.static(dist, {
      index: false,
      setHeaders(res, file) {
        const immutable = file.includes(`${path.sep}assets${path.sep}`)
        res.setHeader(
          'Cache-Control',
          immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
        )
      },
    }),
  )
  // Every other page path belongs to the client-side router; unknown API paths still get JSON 404s.
  app.get(/^\/(?!api(?:\/|$)).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(dist, 'index.html'))
  })
}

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
  if (env.CLIENT_DIST_DIR) serveClient(app, path.resolve(env.CLIENT_DIST_DIR))

  app.use(notFound)
  app.use(errorHandler)

  return app
}
