import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

const RETENTION_SECONDS = 30 * 24 * 60 * 60

// Server errors behind API responses, kept for a month so admins can review them.
const errorEventSchema = new mongoose.Schema(
  {
    requestId: String,
    method: String,
    path: String,
    status: { type: Number, required: true },
    code: String,
    message: String,
    stack: String,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

errorEventSchema.index({ createdAt: -1 }, { expireAfterSeconds: RETENTION_SECONDS })
errorEventSchema.plugin(toJSONPlugin)

export const ErrorEvent = mongoose.model('ErrorEvent', errorEventSchema)
