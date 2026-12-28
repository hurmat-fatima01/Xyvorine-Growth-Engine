import mongoose from 'mongoose'

const externalApiUsageSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    day: { type: String, required: true },
    count: { type: Number, default: 0 },
  },
  { timestamps: true },
)

externalApiUsageSchema.index({ provider: 1, day: 1 }, { unique: true })

export const ExternalApiUsage = mongoose.model('ExternalApiUsage', externalApiUsageSchema)

const today = () => new Date().toISOString().slice(0, 10)

// Atomically reserves one request against a daily quota. Returns false when the quota is used up.
export async function reserveApiCall(provider, dailyLimit) {
  const day = today()
  try {
    const usage = await ExternalApiUsage.findOneAndUpdate(
      { provider, day, count: { $lt: dailyLimit } },
      { $inc: { count: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
    return Boolean(usage)
  } catch (err) {
    // The upsert collides with the existing document once the quota is reached.
    if (err?.code === 11000) return false
    throw err
  }
}

export async function getApiUsage(provider) {
  const usage = await ExternalApiUsage.findOne({ provider, day: today() }).lean()
  return usage?.count ?? 0
}
