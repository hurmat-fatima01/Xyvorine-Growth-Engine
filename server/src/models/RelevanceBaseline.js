import mongoose from 'mongoose'
import { OPPORTUNITY_TYPES } from './Opportunity.js'

// The sampled listing embeddings behind relevance scores, packed as 32-bit floats so a restart
// reads one small document per type instead of hundreds of full listings.
const relevanceBaselineSchema = new mongoose.Schema({
  type: { type: String, enum: OPPORTUNITY_TYPES, required: true, unique: true },
  dimensions: { type: Number, required: true },
  count: { type: Number, required: true },
  vectors: { type: Buffer, required: true },
  sampledAt: { type: Date, required: true },
})

export const RelevanceBaseline = mongoose.model('RelevanceBaseline', relevanceBaselineSchema)
