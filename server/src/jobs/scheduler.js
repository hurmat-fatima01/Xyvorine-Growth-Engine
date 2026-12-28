import { logger } from '../lib/logger.js'
import { SyncRun } from '../models/SyncRun.js'
import {
  embedPendingOpportunities,
  refreshRelevanceBaseline,
} from '../services/embedding.service.js'
import { configuredSources } from '../services/sources/index.js'
import { lastSuccessfulRun, runSync } from '../services/sync.service.js'

const CHECK_INTERVAL_MS = 15 * 60 * 1000
const STARTUP_DELAY_MS = 10_000
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000

async function isDue(source) {
  const last = await lastSuccessfulRun(source.key)
  const dueAt = last ? last.startedAt.getTime() + source.intervalHours * 60 * 60 * 1000 : 0
  if (Date.now() < dueAt) return false

  const lastAttempt = await SyncRun.findOne({ source: source.key }).sort({ startedAt: -1 })
  return (
    !lastAttempt ||
    Date.now() - lastAttempt.startedAt.getTime() >= RETRY_AFTER_FAILURE_MS ||
    lastAttempt.status === 'succeeded'
  )
}

let timer
let checking = false
let embeddingsChecked = false

async function syncDueSources() {
  if (checking) return
  checking = true
  let synced = false
  try {
    for (const source of configuredSources()) {
      if (await isDue(source)) {
        await runSync(source.key, { trigger: 'schedule' })
        synced = true
      }
    }
  } catch (err) {
    logger.error({ err }, 'Scheduled sync check failed')
  } finally {
    checking = false
  }

  // Embeddings follow content changes, so they are refreshed after syncs and once per start.
  if (synced || !embeddingsChecked) {
    embeddingsChecked = true
    await embedPendingOpportunities().catch((err) =>
      logger.error({ err }, 'Updating opportunity embeddings failed'),
    )
    // Loaded here so the first profile search after a restart does not wait for it.
    await refreshRelevanceBaseline().catch((err) =>
      logger.warn({ err }, 'Could not load the relevance baseline'),
    )
  }
}

export async function startScheduler() {
  // Runs left in "running" were cut off by a restart. This assumes a single API instance runs syncs.
  await SyncRun.updateMany(
    { status: 'running' },
    { $set: { status: 'failed', error: 'Interrupted by server restart', finishedAt: new Date() } },
  )

  const sources = configuredSources().map((source) => source.key)
  logger.info({ sources }, 'Opportunity sync scheduler started')

  setTimeout(syncDueSources, STARTUP_DELAY_MS).unref()
  timer = setInterval(syncDueSources, CHECK_INTERVAL_MS)
  timer.unref()
}

export function stopScheduler() {
  clearInterval(timer)
}
