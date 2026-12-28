import { AppError } from '../lib/AppError.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Conversation, MAX_STORED_MESSAGES } from '../models/Conversation.js'
import { OpportunityAnalysis } from '../models/OpportunityAnalysis.js'
import { aiService } from './aiService.js'
import { recordAiUsage } from './aiUsage.service.js'
import { getOpportunity } from './opportunity.service.js'

// First requests for an opportunity download and index its documents, which can take a while.
const ANALYSIS_TIMEOUT_MS = 240_000
const CHAT_TIMEOUT_MS = 180_000
const HISTORY_MESSAGES = 10
const MAX_HISTORY_CHARACTERS = 8000
const MAX_DESCRIPTION_CHARACTERS = 300_000

const isWebLink = (url) => /^https?:\/\//i.test(url ?? '')

export function toAiOpportunity(opportunity) {
  const o = opportunity.toJSON()
  return {
    id: o.id,
    source: o.source,
    type: o.type,
    title: o.title,
    number: o.number,
    agency: o.agency,
    office: o.office,
    noticeType: o.noticeType,
    status: o.status,
    postedDate: o.postedDate,
    closeDate: o.closeDate,
    archiveDate: o.archiveDate,
    description: o.description?.slice(0, MAX_DESCRIPTION_CHARACTERS),
    eligibility: o.eligibility?.slice(0, 100_000),
    applicantTypes: o.applicantTypes,
    categories: o.categories,
    fundingInstruments: o.fundingInstruments,
    naicsCodes: o.naicsCodes,
    setAside: o.setAside,
    award: o.award,
    location: o.location,
    contacts: o.contacts?.slice(0, 20),
    documents: (o.documents ?? [])
      .filter((doc) => isWebLink(doc.url))
      .slice(0, 100)
      .map(({ name, url, description, mimeType, sizeBytes }) => ({
        name: name || 'Document',
        url,
        description,
        mimeType,
        sizeBytes,
      })),
    sourceUrl: o.sourceUrl,
  }
}

export function toAiProfile(profile) {
  if (!profile) return undefined
  const { businessName, industry, description, productsAndServices, capabilities } = profile
  return {
    businessName,
    industry,
    description,
    productsAndServices,
    capabilities,
    certifications: profile.certifications,
    areasOfInterest: profile.areasOfInterest,
    naicsCodes: profile.naicsCodes,
    size: profile.size,
    location: profile.location,
  }
}

export async function tracked(operation, { userId, opportunityId }, run) {
  const startedAt = Date.now()
  try {
    const data = await run()
    await recordAiUsage({ userId, opportunityId, operation, startedAt, usage: data.usage })
    return data
  } catch (err) {
    await recordAiUsage({ userId, opportunityId, operation, startedAt, error: err })
    throw err
  }
}

export async function getAnalysis(opportunityId) {
  return OpportunityAnalysis.findOne({ opportunity: opportunityId })
}

// Concurrent requests for the same opportunity share one generation instead of paying twice.
const inFlight = new Map()

export async function generateAnalysis(opportunityId, { userId, requestId, refresh = false }) {
  if (!refresh) {
    const existing = await getAnalysis(opportunityId)
    if (existing) return existing
  }
  if (inFlight.has(opportunityId)) return inFlight.get(opportunityId)

  const pending = (async () => {
    const opportunity = await getOpportunity(opportunityId)
    const data = await tracked('analysis', { userId, opportunityId }, async () => {
      const response = await aiService.request(`/v1/opportunities/${opportunityId}/analysis`, {
        method: 'POST',
        body: { opportunity: toAiOpportunity(opportunity) },
        requestId,
        timeoutMs: ANALYSIS_TIMEOUT_MS,
      })
      return response.data
    })
    const generation = data.usage?.findLast((entry) => entry.outputTokens > 0)
    return OpportunityAnalysis.findOneAndUpdate(
      { opportunity: opportunityId },
      {
        $set: {
          analysis: data.analysis,
          sources: data.sources,
          documents: data.index?.documents ?? [],
          model: generation?.model,
          generatedBy: userId,
          generatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    )
  })()

  inFlight.set(opportunityId, pending)
  try {
    return await pending
  } finally {
    inFlight.delete(opportunityId)
  }
}

export async function getConversation(userId, opportunityId) {
  const conversation = await Conversation.findOne({ user: userId, opportunity: opportunityId })
  return conversation?.messages ?? []
}

export async function sendMessage(userId, opportunityId, content, { requestId }) {
  const [opportunity, conversation, profile] = await Promise.all([
    getOpportunity(opportunityId),
    Conversation.findOne({ user: userId, opportunity: opportunityId }),
    BusinessProfile.findOne({ user: userId }),
  ])

  const history = (conversation?.messages ?? []).slice(-HISTORY_MESSAGES).map((message) => ({
    role: message.role,
    content: message.content.slice(0, MAX_HISTORY_CHARACTERS),
  }))

  const asked = new Date()
  const data = await tracked('chat', { userId, opportunityId }, async () => {
    const response = await aiService.request(`/v1/opportunities/${opportunityId}/chat`, {
      method: 'POST',
      body: {
        opportunity: toAiOpportunity(opportunity),
        question: content,
        history,
        profile: toAiProfile(profile),
      },
      requestId,
      timeoutMs: CHAT_TIMEOUT_MS,
    })
    return response.data
  })

  const updated = await Conversation.findOneAndUpdate(
    { user: userId, opportunity: opportunityId },
    {
      $push: {
        messages: {
          $each: [
            { role: 'user', content, createdAt: asked },
            {
              role: 'assistant',
              content: data.answer,
              sources: data.sources,
              createdAt: new Date(),
            },
          ],
          $slice: -MAX_STORED_MESSAGES,
        },
      },
    },
    { upsert: true, returnDocument: 'after' },
  )
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'The conversation could not be saved')
  return updated.messages.slice(-2)
}

export async function clearConversation(userId, opportunityId) {
  await Conversation.deleteOne({ user: userId, opportunity: opportunityId })
}
