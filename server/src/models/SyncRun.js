import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

const syncRunSchema = new mongoose.Schema(
  {
    source: { type: String, required: true },
    trigger: { type: String, enum: ['schedule', 'manual'], required: true },
    status: { type: String, enum: ['running', 'succeeded', 'failed', 'skipped'], required: true },
    startedAt: { type: Date, required: true },
    finishedAt: Date,
    fetched: { type: Number, default: 0 },
    upserted: { type: Number, default: 0 },
    modified: { type: Number, default: 0 },
    closed: { type: Number, default: 0 },
    enriched: { type: Number, default: 0 },
    error: String,
    // Source-specific paging state, read back by the next run.
    cursor: mongoose.Schema.Types.Mixed,
  },
  { timestamps: false },
)

syncRunSchema.index({ source: 1, startedAt: -1 })
syncRunSchema.plugin(toJSONPlugin)

export const SyncRun = mongoose.model('SyncRun', syncRunSchema)
