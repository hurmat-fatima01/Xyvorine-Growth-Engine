import mongoose from 'mongoose'
import { env } from './env.js'
import { logger } from '../lib/logger.js'

mongoose.set('strictQuery', true)

export async function connectDatabase() {
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'))
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'))
  mongoose.connection.on('error', (err) => logger.error({ err }, 'MongoDB connection error'))

  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME,
    serverSelectionTimeoutMS: 10_000,
    autoIndex: !env.isProduction,
  })

  logger.info({ db: mongoose.connection.name }, 'MongoDB connected')
}

export async function disconnectDatabase() {
  await mongoose.disconnect()
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected
}
