import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const BUSINESS_SIZES = ['1', '2-10', '11-50', '51-200', '201-500', '500+']

const locationSchema = new mongoose.Schema(
  {
    city: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    country: { type: String, trim: true, maxlength: 100, default: 'United States' },
    postalCode: { type: String, trim: true, maxlength: 20 },
  },
  { _id: false },
)

const businessProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    businessName: { type: String, required: true, trim: true, maxlength: 200 },
    industry: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 5000 },
    productsAndServices: { type: [String], default: [] },
    location: { type: locationSchema, default: () => ({}) },
    size: { type: String, enum: BUSINESS_SIZES },
    certifications: { type: [String], default: [] },
    areasOfInterest: { type: [String], default: [] },
    capabilities: { type: [String], default: [] },
    naicsCodes: { type: [String], default: [] },
    embedding: { type: [Number], default: undefined, select: false },
    embeddingHash: { type: String, select: false },
  },
  { timestamps: true },
)

businessProfileSchema.plugin(toJSONPlugin, { hide: ['embedding', 'embeddingHash'] })

export const BusinessProfile = mongoose.model('BusinessProfile', businessProfileSchema)
