import { createHash } from 'node:crypto'
import { AppError } from '../lib/AppError.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { OpportunityFit } from '../models/OpportunityFit.js'
import { aiService } from './aiService.js'
import { getOpportunity } from './opportunity.service.js'
import { toAiOpportunity, toAiProfile, tracked } from './opportunityAi.service.js'

const FIT_TIMEOUT_MS = 240_000

export function profileHash(profile) {
  return createHash('sha256')
    .update(JSON.stringify(toAiProfile(profile)))
    .digest('hex')
}

function present(record, profile) {
  if (!record) return null
  return { ...record.toJSON(), stale: !profile || record.profileHash !== profileHash(profile) }
}

export async function getFit(userId, opportunityId) {
  const [record, profile] = await Promise.all([
    OpportunityFit.findOne({ user: userId, opportunity: opportunityId }),
    BusinessProfile.findOne({ user: userId }),
  ])
  return present(record, profile)
}

/** Fit level per opportunity id for the given opportunities, marked stale after profile edits. */
export async function fitSummaries(userId, opportunityIds) {
  if (!opportunityIds.length) return new Map()
  const [records, profile] = await Promise.all([
    OpportunityFit.find({ user: userId, opportunity: { $in: opportunityIds } })
      .select({ opportunity: 1, level: 1, profileHash: 1, generatedAt: 1 })
      .lean(),
    BusinessProfile.findOne({ user: userId }),
  ])
  const digest = profile && profileHash(profile)
  return new Map(
    records.map((record) => [
      String(record.opportunity),
      {
        level: record.level,
        generatedAt: record.generatedAt,
        stale: record.profileHash !== digest,
      },
    ]),
  )
}

const inFlight = new Map()

export async function assessFit(userId, opportunityId, { requestId, refresh = false }) {
  const profile = await BusinessProfile.findOne({ user: userId })
  if (!profile) throw AppError.badRequest('Create a business profile to check how you fit')
  const digest = profileHash(profile)

  if (!refresh) {
    const existing = await OpportunityFit.findOne({ user: userId, opportunity: opportunityId })
    if (existing?.profileHash === digest) return present(existing, profile)
  }

  const key = `${userId}:${opportunityId}`
  if (!inFlight.has(key)) {
    const pending = (async () => {
      const opportunity = await getOpportunity(opportunityId)
      const data = await tracked('fit', { userId, opportunityId }, async () => {
        const response = await aiService.request(`/v1/opportunities/${opportunityId}/fit`, {
          method: 'POST',
          body: { opportunity: toAiOpportunity(opportunity), profile: toAiProfile(profile) },
          requestId,
          timeoutMs: FIT_TIMEOUT_MS,
        })
        return response.data
      })
      return OpportunityFit.findOneAndUpdate(
        { user: userId, opportunity: opportunityId },
        {
          $set: {
            profileHash: digest,
            level: data.fit.level,
            fit: data.fit,
            sources: data.sources,
            model: data.usage?.findLast((entry) => entry.outputTokens > 0)?.model,
            generatedAt: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after', runValidators: true },
      )
    })()
    inFlight.set(key, pending)
    pending.finally(() => inFlight.delete(key)).catch(() => {})
  }
  return present(await inFlight.get(key), profile)
}
