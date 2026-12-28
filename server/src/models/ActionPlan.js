import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

const actionPlanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    model: String,
    generatedAt: Date,
  },
  { timestamps: true },
)

actionPlanSchema.index({ user: 1, opportunity: 1 }, { unique: true })
actionPlanSchema.index({ user: 1, updatedAt: -1 })
actionPlanSchema.plugin(toJSONPlugin)

export const ActionPlan = mongoose.model('ActionPlan', actionPlanSchema)
