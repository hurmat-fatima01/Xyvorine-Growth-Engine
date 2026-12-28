import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const AI_OPERATIONS = ['analysis', 'chat']

const modelUsageSchema = new mongoose.Schema(
  {
    model: String,
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    calls: { type: Number, default: 0 },
  },
  { _id: false },
)

const aiUsageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity' },
    operation: { type: String, enum: AI_OPERATIONS, required: true },
    status: { type: String, enum: ['succeeded', 'failed'], required: true },
    errorCode: String,
    models: { type: [modelUsageSchema], default: [] },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    durationMs: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

aiUsageSchema.index({ user: 1, createdAt: -1 })
aiUsageSchema.index({ createdAt: -1 })
aiUsageSchema.plugin(toJSONPlugin)

export const AiUsage = mongoose.model('AiUsage', aiUsageSchema)
