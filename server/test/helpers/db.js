import mongoose from 'mongoose'

export const hasDatabase = !process.env.MONGODB_URI.includes('127.0.0.1:1/unused')

// Atlas readWrite roles cannot drop databases, so tests clear collections instead.
async function clearCollections() {
  const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()
  await Promise.all(
    collections
      .filter(({ name }) => !name.startsWith('system.'))
      .map(({ name }) => mongoose.connection.db.collection(name).deleteMany({})),
  )
}

export async function connectTestDatabase() {
  const { connectDatabase } = await import('../../src/config/db.js')
  await connectDatabase()
  await clearCollections()
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
}

export async function disconnectTestDatabase() {
  try {
    await clearCollections()
  } finally {
    await mongoose.disconnect()
  }
}
