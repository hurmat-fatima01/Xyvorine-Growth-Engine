import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

const savedOpportunitySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

savedOpportunitySchema.index({ user: 1, opportunity: 1 }, { unique: true })
savedOpportunitySchema.index({ user: 1, createdAt: -1 })
savedOpportunitySchema.plugin(toJSONPlugin)

export const SavedOpportunity = mongoose.model('SavedOpportunity', savedOpportunitySchema)
