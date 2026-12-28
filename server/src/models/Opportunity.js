import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const OPPORTUNITY_SOURCES = ['grants_gov', 'sam_gov']
export const OPPORTUNITY_TYPES = ['grant', 'contract']
export const OPPORTUNITY_STATUSES = ['forecasted', 'open', 'closed']

const contactSchema = new mongoose.Schema(
  { name: String, title: String, email: String, phone: String },
  { _id: false },
)

const documentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: String,
    url: { type: String, required: true },
    mimeType: String,
    sizeBytes: Number,
  },
  { _id: false },
)

const opportunitySchema = new mongoose.Schema(
  {
    source: { type: String, enum: OPPORTUNITY_SOURCES, required: true },
    sourceId: { type: String, required: true },
    type: { type: String, enum: OPPORTUNITY_TYPES, required: true },
    noticeType: String,
    status: { type: String, enum: OPPORTUNITY_STATUSES, required: true },

    title: { type: String, required: true },
    number: String,
    agency: String,
    office: String,
    description: String,
    eligibility: String,

    postedDate: Date,
    closeDate: Date,
    archiveDate: Date,

    naicsCodes: { type: [String], default: [] },
    setAside: String,
    applicantTypes: { type: [String], default: [] },
    categories: { type: [String], default: [] },
    fundingInstruments: { type: [String], default: [] },
    assistanceListings: { type: [String], default: [] },
    award: {
      floor: Number,
      ceiling: Number,
      estimatedTotal: Number,
      numberOfAwards: Number,
    },
    location: {
      city: String,
      state: String,
      country: String,
      postalCode: String,
    },
    contacts: { type: [contactSchema], default: [] },
    documents: { type: [documentSchema], default: [] },
    sourceUrl: String,
    descriptionUrl: { type: String, select: false },

    lastSeenAt: { type: Date, required: true },
    detailsFetchedAt: Date,

    // Used for matching and natural-language search; see services/embedding.service.js.
    embedding: { type: [Number], default: undefined, select: false },
    embeddingHash: { type: String, select: false },
    embeddedAt: Date,
  },
  { timestamps: true },
)

opportunitySchema.index({ source: 1, sourceId: 1 }, { unique: true })
opportunitySchema.index({ status: 1, closeDate: 1 })
// Covers the relevance baseline's id sampling and the admin embedding counts, so neither has to
// read full documents (each carries a large embedding).
opportunitySchema.index({ type: 1, status: 1, embeddedAt: 1, _id: 1 })
opportunitySchema.index({ postedDate: -1 })
opportunitySchema.index({ naicsCodes: 1 })
opportunitySchema.index({ agency: 1 })
opportunitySchema.index({ source: 1, detailsFetchedAt: 1 })
opportunitySchema.index(
  {
    title: 'text',
    agency: 'text',
    office: 'text',
    categories: 'text',
    description: 'text',
    eligibility: 'text',
  },
  {
    name: 'opportunity_text',
    weights: { title: 10, agency: 4, office: 3, categories: 3, description: 2, eligibility: 1 },
  },
)

opportunitySchema.plugin(toJSONPlugin, {
  hide: ['descriptionUrl', 'embedding', 'embeddingHash', 'embeddedAt'],
})

export const Opportunity = mongoose.model('Opportunity', opportunitySchema)
