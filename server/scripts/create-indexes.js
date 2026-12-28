import { readdir } from 'node:fs/promises'
import mongoose from 'mongoose'
import { connectDatabase, disconnectDatabase } from '../src/config/db.js'

// Production runs with autoIndex off, so indexes are created deliberately with this script after
// a deployment that adds or changes them. Existing indexes are left as they are.
const modelsDir = new URL('../src/models/', import.meta.url)
for (const file of await readdir(modelsDir)) {
  if (file.endsWith('.js')) await import(new URL(file, modelsDir))
}

await connectDatabase()
try {
  for (const model of Object.values(mongoose.models)) {
    await model.createIndexes()
    console.error(`${model.modelName}: indexes ready`)
  }
} finally {
  await disconnectDatabase()
}
