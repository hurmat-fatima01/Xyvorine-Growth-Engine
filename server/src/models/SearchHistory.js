import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

const searchHistorySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    query: { type: String, trim: true, maxlength: 200 },
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    resultCount: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

searchHistorySchema.index({ user: 1, createdAt: -1 })
searchHistorySchema.plugin(toJSONPlugin)

export const SearchHistory = mongoose.model('SearchHistory', searchHistorySchema)
