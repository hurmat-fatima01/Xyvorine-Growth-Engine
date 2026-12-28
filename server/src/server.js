import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/db.js'
import { env } from './config/env.js'
import { startScheduler, stopScheduler } from './jobs/scheduler.js'
import { logger } from './lib/logger.js'

const SHUTDOWN_TIMEOUT_MS = 10_000

async function start() {
  await connectDatabase()

  const server = createApp().listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API server listening')
    if (env.SYNC_ENABLED) {
      startScheduler().catch((err) => logger.error({ err }, 'Failed to start sync scheduler'))
    }
  })

  server.on('error', async (err) => {
    logger.fatal(
      { err },
      err.code === 'EADDRINUSE' ? `Port ${env.PORT} is already in use` : 'HTTP server error',
    )
    await disconnectDatabase().catch(() => {})
    process.exit(1)
  })

  let shuttingDown = false

  async function shutdown(signal) {
    if (shuttingDown) return
    shuttingDown = true
    logger.info({ signal }, 'Shutting down')
    stopScheduler()

    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit')
      process.exit(1)
    }, SHUTDOWN_TIMEOUT_MS)
    forceExit.unref()

    server.close(async () => {
      await disconnectDatabase().catch((err) => logger.error({ err }, 'Error closing MongoDB'))
      process.exit(0)
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection')
  process.exit(1)
})

start().catch((err) => {
  logger.fatal({ err }, 'Failed to start API server')
  process.exit(1)
})
