import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const FIT_LEVELS = ['strong', 'possible', 'weak']

const opportunityFitSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
    // The profile the assessment was made against, so a later profile edit marks it out of date.
    profileHash: { type: String, required: true },
    level: { type: String, enum: FIT_LEVELS, required: true },
    fit: { type: mongoose.Schema.Types.Mixed, required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    model: String,
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true },
)

opportunityFitSchema.index({ user: 1, opportunity: 1 }, { unique: true })
opportunityFitSchema.index({ user: 1, generatedAt: -1 })
opportunityFitSchema.plugin(toJSONPlugin, { hide: ['profileHash'] })

export const OpportunityFit = mongoose.model('OpportunityFit', opportunityFitSchema)
