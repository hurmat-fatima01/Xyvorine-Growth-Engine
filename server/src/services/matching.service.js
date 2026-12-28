import { logger } from '../lib/logger.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Opportunity } from '../models/Opportunity.js'
import {
  OPPORTUNITY_VECTOR_INDEX,
  cosine,
  embedQuery,
  profileEmbeddingText,
  profileVector,
  relevanceScale,
} from './embedding.service.js'
import { RELEVANCE, checkOpportunity, matchLevel } from './matchRules.js'

const PROFILE_CANDIDATES = 400
const HYBRID_CANDIDATES = 200
const RRF_K = 60
// Below this, a listing found only by meaning is too loosely related to show for a typed query.
const HYBRID_MARGIN = 0.4

// Atlas reports cosine similarity rescaled to 0..1; convert back to -1..1.
const toCosine = (score) => score * 2 - 1

const RULE_FIELDS = { applicantTypes: 1 }

/**
 * Nearest active opportunities by meaning, with the caller's filters applied afterwards.
 * Returns [] when vector search is unavailable or the index has no embeddings yet.
 */
export async function vectorCandidates(vector, { match, type, limit, projection }) {
  try {
    const [rows, scale] = await Promise.all([
      Opportunity.aggregate([
        {
          $vectorSearch: {
            index: OPPORTUNITY_VECTOR_INDEX,
            path: 'embedding',
            queryVector: vector,
            numCandidates: limit * 5,
            limit,
            filter: { status: { $in: ['open', 'forecasted'] }, ...(type && { type }) },
          },
        },
        { $addFields: { similarity: { $meta: 'vectorSearchScore' } } },
        { $match: match },
        { $project: { ...projection, type: 1, similarity: 1 } },
      ]),
      relevanceScale(vector),
    ])
    if (!scale) return []
    return rows.map((row) => ({ ...row, relevance: scale(toCosine(row.similarity), row.type) }))
  } catch (err) {
    logger.warn({ err }, 'Vector search failed')
    return []
  }
}

function withMatch(candidate, profile, relevance) {
  const checks = checkOpportunity(candidate, profile)
  const { applicantTypes, similarity: _raw, relevance: _relevance, ...item } = candidate
  const scored = relevance !== null
  let level = checks.excluded ? 'weak' : null
  if (scored) level = matchLevel(relevance, candidate.type, checks)
  // Grants and contracts have their own relevance scales; measuring from each type's "possible"
  // threshold lets both appear in one ranking.
  const base = scored ? relevance - RELEVANCE[candidate.type].possible : 0
  return {
    item: { ...item, match: { level, reasons: checks.reasons } },
    rank: base + checks.adjustment - (checks.excluded ? 0.1 : 0),
  }
}

/**
 * Ranks opportunities for a business profile. Uses embeddings when available; otherwise falls
 * back to keyword candidates supplied by the caller, ranked by the rule checks alone.
 */
export async function rankForProfile(profile, { match, type, query, projection, keywordFallback }) {
  let vector = null
  try {
    vector = query
      ? await embedQuery(`${query}\n${profileEmbeddingText(profile)}`, { userId: profile.user })
      : await profileVector(profile._id, { userId: profile.user })
  } catch (err) {
    logger.warn({ err }, 'Could not embed the business profile; using keyword matching')
  }

  const candidates = vector
    ? await vectorCandidates(vector, {
        match,
        type,
        limit: PROFILE_CANDIDATES,
        projection: { ...projection, ...RULE_FIELDS },
      })
    : []
  if (candidates.length) {
    const ranked = candidates.map((c) => withMatch(c, profile, c.relevance))
    return { method: 'semantic', ranked }
  }

  const fallback = await keywordFallback({ ...projection, ...RULE_FIELDS })
  return {
    method: 'keyword',
    // Keyword order is kept; the rule checks only push down listings that exclude the business.
    ranked: fallback.map((c, index) => {
      const result = withMatch(c, profile, null)
      return { ...result, rank: -index / fallback.length + result.rank }
    }),
  }
}

/**
 * Natural-language search: listings found by keyword and by meaning are merged with reciprocal
 * rank fusion, so exact terms and paraphrases both count. Returns null if embeddings are unusable.
 */
export async function hybridIds(query, { match, type, keywordIds, userId }) {
  let vector
  try {
    vector = await embedQuery(query, { userId })
  } catch (err) {
    logger.warn({ err }, 'Could not embed the search query; using keyword search')
    return null
  }

  const semantic = (
    await vectorCandidates(vector, {
      match,
      type,
      limit: HYBRID_CANDIDATES,
      projection: { _id: 1 },
    })
  ).filter(
    (row) =>
      row.relevance !== null && row.relevance >= RELEVANCE[row.type].possible - HYBRID_MARGIN,
  )
  if (!semantic.length) return null

  const scores = new Map()
  const add = (ids) =>
    ids.forEach((id, rank) => {
      const key = String(id)
      scores.set(key, (scores.get(key) ?? 0) + 1 / (RRF_K + rank + 1))
    })
  add(keywordIds)
  add(semantic.map((row) => row._id))
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

/** Match level and reasons for one opportunity, without calling the language model. */
export async function matchOpportunity(opportunityId, userId) {
  const profile = await BusinessProfile.findOne({ user: userId }).lean()
  if (!profile) return null
  const opportunity = await Opportunity.findById(opportunityId).select('+embedding').lean()
  if (!opportunity) return null

  let relevance = null
  if (opportunity.embedding?.length) {
    try {
      const vector = await profileVector(profile._id, { userId })
      const scale = vector && (await relevanceScale(vector))
      if (scale) relevance = scale(cosine(vector, opportunity.embedding), opportunity.type)
    } catch (err) {
      logger.warn({ err }, 'Could not embed the business profile')
    }
  }
  const { item } = withMatch(opportunity, profile, relevance)
  return { ...item.match, method: relevance === null ? 'rules' : 'semantic' }
}
