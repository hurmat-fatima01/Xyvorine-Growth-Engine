import { env } from '../config/env.js'
import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { logger } from '../lib/logger.js'
import { Opportunity } from '../models/Opportunity.js'
import { SyncRun } from '../models/SyncRun.js'
import { getSource } from './sources/index.js'

const STALE_RUN_MS = 2 * 60 * 60 * 1000
const DETAILS_MAX_AGE_MS = 7 * DAY_MS
const ENRICH_CONCURRENCY = 4

function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined))
}

async function upsertBatch(items, seenAt) {
  if (!items.length) return { upserted: 0, modified: 0 }
  const result = await Opportunity.bulkWrite(
    items.map((item) => ({
      updateOne: {
        filter: { source: item.source, sourceId: item.sourceId },
        update: { $set: { ...compact(item), lastSeenAt: seenAt } },
        upsert: true,
      },
    })),
    { ordered: false },
  )
  return { upserted: result.upsertedCount, modified: result.modifiedCount }
}

export async function enrichOpportunity(opportunity) {
  const source = getSource(opportunity.source)
  if (!source?.fetchDetails) return null

  const details = await source.fetchDetails(opportunity)
  if (!details) return null

  return Opportunity.findByIdAndUpdate(
    opportunity._id,
    { $set: { ...compact(details), detailsFetchedAt: new Date() } },
    { returnDocument: 'after' },
  )
}

async function enrichPending(source, limit) {
  const pending = await Opportunity.find({
    source: source.key,
    status: { $in: ['open', 'forecasted'] },
    $or: [
      { detailsFetchedAt: { $exists: false } },
      { detailsFetchedAt: { $lt: new Date(Date.now() - DETAILS_MAX_AGE_MS) } },
    ],
  })
    .select('+descriptionUrl')
    .sort({ detailsFetchedAt: 1, postedDate: -1 })
    .limit(limit)

  let enriched = 0
  let index = 0
  async function worker() {
    while (index < pending.length) {
      const opportunity = pending[index++]
      try {
        if (await enrichOpportunity(opportunity)) enriched += 1
      } catch (err) {
        logger.warn({ err, opportunityId: opportunity.id }, 'Failed to fetch opportunity details')
      }
    }
  }
  await Promise.all(Array.from({ length: ENRICH_CONCURRENCY }, worker))
  return enriched
}

export async function closeExpiredOpportunities() {
  const result = await Opportunity.updateMany(
    { status: 'open', closeDate: { $lt: startOfTodayUtc() } },
    { $set: { status: 'closed' } },
  )
  return result.modifiedCount
}

export async function runSync(sourceKey, { trigger = 'manual' } = {}) {
  const source = getSource(sourceKey)
  if (!source) throw AppError.notFound(`Unknown source "${sourceKey}"`)
  if (!source.isConfigured()) {
    throw AppError.badRequest(`${source.label} is not configured`)
  }

  const running = await SyncRun.findOne({
    source: source.key,
    status: 'running',
    startedAt: { $gt: new Date(Date.now() - STALE_RUN_MS) },
  })
  if (running) {
    return SyncRun.create({
      source: source.key,
      trigger,
      status: 'skipped',
      startedAt: new Date(),
      finishedAt: new Date(),
      error: 'A sync for this source is already running',
    })
  }

  const previous = await lastSuccessfulRun(source.key)
  const context = { cursor: previous?.cursor }
  const startedAt = new Date()
  const run = await SyncRun.create({ source: source.key, trigger, status: 'running', startedAt })
  const log = logger.child({ source: source.key, syncRunId: run.id })
  log.info('Sync started')

  try {
    for await (const batch of source.fetchAll(context)) {
      const { upserted, modified } = await upsertBatch(batch, startedAt)
      run.fetched += batch.length
      run.upserted += upserted
      run.modified += modified
    }

    if (source.fullSnapshot && run.fetched > 0) {
      const result = await Opportunity.updateMany(
        {
          source: source.key,
          status: { $in: ['open', 'forecasted'] },
          lastSeenAt: { $lt: startedAt },
        },
        { $set: { status: 'closed' } },
      )
      run.closed += result.modifiedCount
    }
    run.closed += await closeExpiredOpportunities()

    if (source.enrichDuringSync) {
      run.enriched = await enrichPending(source, env.SYNC_ENRICH_LIMIT)
    }

    run.cursor = context.cursor
    run.status = 'succeeded'
    log.info(
      { fetched: run.fetched, upserted: run.upserted, closed: run.closed, enriched: run.enriched },
      'Sync finished',
    )
  } catch (err) {
    run.status = 'failed'
    run.error = err.message
    log.error({ err }, 'Sync failed')
  } finally {
    run.finishedAt = new Date()
    await run.save()
  }

  return run
}

export async function lastSuccessfulRun(sourceKey) {
  return SyncRun.findOne({ source: sourceKey, status: 'succeeded' }).sort({ startedAt: -1 })
}
