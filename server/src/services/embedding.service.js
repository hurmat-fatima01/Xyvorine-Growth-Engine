import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { AppError } from '../lib/AppError.js'
import { logger } from '../lib/logger.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { OPPORTUNITY_TYPES, Opportunity } from '../models/Opportunity.js'
import { RelevanceBaseline } from '../models/RelevanceBaseline.js'
import { aiService } from './aiService.js'
import { recordAiUsage } from './aiUsage.service.js'

export const OPPORTUNITY_VECTOR_INDEX = 'opportunity_embeddings'
const BATCH_SIZE = 100
const DESCRIPTION_CHARACTERS = 3000
const ELIGIBILITY_CHARACTERS = 800
const RATE_LIMIT_PAUSE_MS = 60_000
const MAX_RATE_LIMIT_PAUSES = 5
const QUERY_CACHE_SIZE = 500

const ACTIVE = { status: { $in: ['open', 'forecasted'] } }
const hash = (text) => createHash('sha256').update(text).digest('hex')
const clip = (text, length) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, length)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const lines = (rows) =>
  rows
    .filter(([, value]) => value && (!Array.isArray(value) || value.length))
    .map(([label, value]) => `${label}: ${Array.isArray(value) ? value.join(', ') : value}`)
    .join('\n')

// What an opportunity is about, not its dates or contacts, so routine syncs do not re-embed it.
export function opportunityEmbeddingText(o) {
  return lines([
    ['Title', o.title],
    ['Type', o.type === 'contract' ? 'Federal contract' : 'Federal grant'],
    ['Notice type', o.noticeType],
    ['Agency', [o.agency, o.office].filter(Boolean).join(' / ')],
    ['Categories', o.categories],
    ['NAICS', o.naicsCodes],
    ['Set-aside', o.setAside],
    ['Eligible applicants', o.applicantTypes],
    ['Description', clip(o.description, DESCRIPTION_CHARACTERS)],
    ['Eligibility', clip(o.eligibility, ELIGIBILITY_CHARACTERS)],
  ])
}

export function profileEmbeddingText(p) {
  return lines([
    ['Industry', p.industry],
    ['Business description', clip(p.description, 2000)],
    ['Products and services', p.productsAndServices],
    ['Capabilities', p.capabilities],
    ['Areas of interest', p.areasOfInterest],
    ['NAICS', p.naicsCodes],
    ['Certifications', p.certifications],
  ])
}

export async function embedTexts(texts, taskType, { requestId } = {}) {
  const response = await aiService.request('/v1/embeddings', {
    method: 'POST',
    body: { texts, taskType },
    requestId,
    timeoutMs: 120_000,
  })
  return response.data
}

// Query embeddings are cached so paging through results does not repeat the call.
const queryCache = new Map()

export async function embedQuery(text, { userId, requestId } = {}) {
  const key = text.trim().toLowerCase()
  if (queryCache.has(key)) {
    const vector = queryCache.get(key)
    queryCache.delete(key)
    queryCache.set(key, vector)
    return vector
  }

  const startedAt = Date.now()
  try {
    const data = await embedTexts([text], 'RETRIEVAL_QUERY', { requestId })
    await recordAiUsage({ userId, operation: 'search', startedAt, usage: data.usage })
    const [vector] = data.vectors
    queryCache.set(key, vector)
    if (queryCache.size > QUERY_CACHE_SIZE) queryCache.delete(queryCache.keys().next().value)
    return vector
  } catch (err) {
    await recordAiUsage({ userId, operation: 'search', startedAt, error: err })
    throw err
  }
}

/** The profile's embedding, computed again only when the profile's content has changed. */
export async function profileVector(profileId, { userId, requestId } = {}) {
  const profile = await BusinessProfile.findById(profileId).select('+embedding +embeddingHash')
  if (!profile) return null
  const text = profileEmbeddingText(profile)
  if (!text) return null

  const digest = hash(text)
  if (profile.embeddingHash === digest && profile.embedding?.length) return profile.embedding

  const startedAt = Date.now()
  try {
    const data = await embedTexts([text], 'RETRIEVAL_QUERY', { requestId })
    await recordAiUsage({ userId, operation: 'embedding', startedAt, usage: data.usage })
    const [vector] = data.vectors
    await BusinessProfile.updateOne(
      { _id: profile._id },
      { $set: { embedding: vector, embeddingHash: digest } },
    )
    return vector
  } catch (err) {
    await recordAiUsage({ userId, operation: 'embedding', startedAt, error: err })
    throw err
  }
}

// Random samples of listing embeddings, one per listing type, used as the "unrelated" baseline
// for similarity scores. Grant announcements and contract notices are written very differently,
// so each listing is compared with others of its own kind.
const BASELINE_SAMPLE_SIZE = 250
const BASELINE_MIN_SAMPLE = 50
const BASELINE_MAX_AGE_MS = 6 * 60 * 60 * 1000
// Retried sooner while a type is still being embedded, e.g. right after the first sync.
const BASELINE_INCOMPLETE_MAX_AGE_MS = 10 * 60 * 1000
let baseline = { samples: null, loadedAt: 0 }
let baselineLoading = null

async function sampleEmbeddings(type) {
  // Random ids then a fetch by id: $sample after a filter makes Atlas scan the whole collection.
  const ids = await Opportunity.find({ type, ...ACTIVE, embeddedAt: { $gte: new Date(0) } })
    .select('_id')
    .lean()
  const count = Math.min(BASELINE_SAMPLE_SIZE, ids.length)
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(Math.random() * (ids.length - i))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  const rows = await Opportunity.find({
    _id: { $in: ids.slice(0, count).map((row) => row._id) },
    embedding: { $exists: true },
  })
    .select({ _id: 0, embedding: 1 })
    .lean()
  return rows.map((row) => row.embedding)
}

function packVectors(vectors) {
  const dimensions = vectors[0]?.length ?? 0
  const packed = new Float32Array(vectors.length * dimensions)
  vectors.forEach((vector, i) => packed.set(vector, i * dimensions))
  return { dimensions, buffer: Buffer.from(packed.buffer) }
}

function unpackVectors(binary, dimensions, count) {
  const bytes = Buffer.from(binary.buffer ?? binary)
  // Copied so the floats start on a 4-byte boundary.
  const floats = new Float32Array(new Uint8Array(bytes).buffer)
  return Array.from({ length: count }, (_, i) =>
    floats.subarray(i * dimensions, (i + 1) * dimensions),
  )
}

async function storeBaseline(entries) {
  const sampledAt = new Date()
  await RelevanceBaseline.bulkWrite(
    entries
      .filter(([, vectors]) => vectors.length)
      .map(([type, vectors]) => {
        const { dimensions, buffer } = packVectors(vectors)
        return {
          updateOne: {
            filter: { type },
            update: { $set: { dimensions, count: vectors.length, vectors: buffer, sampledAt } },
            upsert: true,
          },
        }
      }),
  )
}

async function loadStoredBaseline() {
  const docs = await RelevanceBaseline.find().lean()
  if (!docs.length) return null
  return {
    samples: Object.fromEntries(
      docs.map((doc) => [doc.type, unpackVectors(doc.vectors, doc.dimensions, doc.count)]),
    ),
    loadedAt: Math.min(...docs.map((doc) => doc.sampledAt.getTime())),
  }
}

/** Takes fresh baseline samples and stores them. Concurrent callers share one run. */
export function refreshRelevanceBaseline() {
  baselineLoading ??= Promise.all(
    OPPORTUNITY_TYPES.map(async (type) => [type, await sampleEmbeddings(type)]),
  )
    .then(async (entries) => {
      baseline = { samples: Object.fromEntries(entries), loadedAt: Date.now() }
      await storeBaseline(entries).catch((err) =>
        logger.warn({ err }, 'Could not store the relevance baseline'),
      )
      logger.info(
        Object.fromEntries(entries.map(([type, vectors]) => [type, vectors.length])),
        'Relevance baseline sampled',
      )
      return baseline.samples
    })
    .finally(() => {
      baselineLoading = null
    })
  return baselineLoading
}

let restoring = null

/** First use after a restart: the stored samples if there are any, otherwise a fresh sample. */
function restoreBaseline() {
  restoring ??= loadStoredBaseline()
    .catch((err) => {
      logger.warn({ err }, 'Could not read the stored relevance baseline')
      return null
    })
    .then((stored) => {
      if (stored && !baseline.samples) baseline = stored
      return baseline.samples ?? refreshRelevanceBaseline()
    })
    .finally(() => {
      restoring = null
    })
  return restoring
}

async function baselineSamples() {
  if (!baseline.samples) await restoreBaseline()
  const complete = Object.values(baseline.samples).every(
    (vectors) => vectors.length >= BASELINE_MIN_SAMPLE,
  )
  const maxAge = complete ? BASELINE_MAX_AGE_MS : BASELINE_INCOMPLETE_MAX_AGE_MS
  if (Date.now() - baseline.loadedAt > maxAge) {
    // Requests keep using the current sample while a fresh one loads.
    refreshRelevanceBaseline().catch((err) =>
      logger.warn({ err }, 'Could not refresh the relevance baseline'),
    )
  }
  return baseline.samples
}

/** Loads the baseline before it is first needed, sampling again only if it is out of date. */
export async function warmRelevanceBaseline() {
  await baselineSamples()
}

function cosineSimilarity(a, b) {
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0
}

/**
 * Turns raw cosine similarity into standard deviations above how similar this vector is to
 * listings of the same type in general. The returned function gives null for a type that does
 * not have enough embedded listings yet; relevanceScale itself is null if no type does.
 */
export async function relevanceScale(vector) {
  const samples = await baselineSamples()
  const stats = {}
  for (const [type, vectors] of Object.entries(samples)) {
    // Samples from a different embedding size (after a model change) cannot be compared.
    if (vectors.length < BASELINE_MIN_SAMPLE || vectors[0].length !== vector.length) continue
    const scores = vectors.map((other) => cosineSimilarity(vector, other))
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length
    const variance = scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length
    stats[type] = { mean, sd: Math.sqrt(variance) || 1 }
  }
  if (!Object.keys(stats).length) return null
  return (similarity, type) => {
    const stat = stats[type]
    return stat ? (similarity - stat.mean) / stat.sd : null
  }
}

export { cosineSimilarity as cosine }

let indexChecked = false

/** Creates the Atlas Vector Search index once the embedding size is known. */
export async function ensureOpportunityVectorIndex(dimensions) {
  if (indexChecked) return
  const collection = mongoose.connection.db.collection(Opportunity.collection.name)
  try {
    const [existing] = await collection.listSearchIndexes(OPPORTUNITY_VECTOR_INDEX).toArray()
    if (!existing) {
      await collection.createSearchIndex({
        name: OPPORTUNITY_VECTOR_INDEX,
        type: 'vectorSearch',
        definition: {
          fields: [
            { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
            { type: 'filter', path: 'type' },
            { type: 'filter', path: 'status' },
          ],
        },
      })
      logger.info({ dimensions }, 'Created opportunity vector search index')
    } else {
      const vector = existing.latestDefinition?.fields?.find((field) => field.type === 'vector')
      if (vector?.numDimensions !== dimensions) {
        logger.error(
          { indexDimensions: vector?.numDimensions, dimensions },
          'Opportunity vector index dimensions do not match the embedding model',
        )
      }
    }
    indexChecked = true
  } catch (err) {
    logger.error({ err }, 'Could not create the opportunity vector search index')
  }
}

async function pendingOpportunities(force) {
  const cursor = Opportunity.aggregate([
    { $match: ACTIVE },
    {
      $project: {
        title: 1,
        type: 1,
        noticeType: 1,
        agency: 1,
        office: 1,
        categories: 1,
        naicsCodes: 1,
        setAside: 1,
        applicantTypes: 1,
        embeddingHash: 1,
        description: { $substrCP: [{ $ifNull: ['$description', ''] }, 0, 4000] },
        eligibility: { $substrCP: [{ $ifNull: ['$eligibility', ''] }, 0, 1200] },
      },
    },
  ]).cursor({ batchSize: 500 })

  const pending = []
  for await (const doc of cursor) {
    const text = opportunityEmbeddingText(doc)
    const digest = hash(text)
    if (force || doc.embeddingHash !== digest) pending.push({ id: doc._id, text, digest })
  }
  return pending
}

let running = false

/**
 * Embeds active opportunities whose content changed since they were last embedded, and drops
 * embeddings of closed ones. Safe to call repeatedly; concurrent calls return immediately.
 */
export async function embedPendingOpportunities({ force = false } = {}) {
  if (running) return { skipped: true }
  running = true
  const summary = { embedded: 0, pending: 0, removed: 0 }
  try {
    const removed = await Opportunity.updateMany(
      { status: 'closed', embedding: { $exists: true } },
      { $unset: { embedding: '', embeddingHash: '', embeddedAt: '' } },
    )
    summary.removed = removed.modifiedCount

    const pending = await pendingOpportunities(force)
    summary.pending = pending.length
    if (!pending.length) {
      // After a restart nothing may need embedding, but the index should still be verified.
      const sample = await Opportunity.findOne({ embedding: { $exists: true } }).select(
        '+embedding',
      )
      if (sample?.embedding?.length) await ensureOpportunityVectorIndex(sample.embedding.length)
      return summary
    }
    logger.info({ pending: pending.length }, 'Embedding opportunities')

    let pauses = 0
    for (let start = 0; start < pending.length;) {
      const batch = pending.slice(start, start + BATCH_SIZE)
      const startedAt = Date.now()
      let data
      try {
        data = await embedTexts(
          batch.map((item) => item.text),
          'RETRIEVAL_DOCUMENT',
        )
      } catch (err) {
        await recordAiUsage({ operation: 'embedding', startedAt, error: err })
        if (err instanceof AppError && err.statusCode === 429 && pauses < MAX_RATE_LIMIT_PAUSES) {
          pauses += 1
          logger.warn({ pauses }, 'Embedding rate limited; pausing')
          await sleep(RATE_LIMIT_PAUSE_MS)
          continue
        }
        throw err
      }
      await recordAiUsage({ operation: 'embedding', startedAt, usage: data.usage })
      await ensureOpportunityVectorIndex(data.dimensions)

      const embeddedAt = new Date()
      await Opportunity.bulkWrite(
        batch.map((item, i) => ({
          updateOne: {
            filter: { _id: item.id },
            update: {
              $set: { embedding: data.vectors[i], embeddingHash: item.digest, embeddedAt },
            },
          },
        })),
        { ordered: false },
      )
      summary.embedded += batch.length
      start += BATCH_SIZE
    }
    logger.info(summary, 'Opportunity embeddings updated')
    return summary
  } finally {
    running = false
  }
}
