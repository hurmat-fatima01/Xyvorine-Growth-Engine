import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

// Built only from the public listing and its documents, so one analysis serves every user.
const opportunityAnalysisSchema = new mongoose.Schema(
  {
    opportunity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Opportunity',
      required: true,
      unique: true,
    },
    analysis: { type: mongoose.Schema.Types.Mixed, required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    documents: { type: [mongoose.Schema.Types.Mixed], default: [] },
    model: String,
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true },
)

opportunityAnalysisSchema.plugin(toJSONPlugin, { hide: ['generatedBy'] })

export const OpportunityAnalysis = mongoose.model('OpportunityAnalysis', opportunityAnalysisSchema)
