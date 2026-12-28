import { env } from '../config/env.js'
import { AppError } from '../lib/AppError.js'
import { logger } from '../lib/logger.js'
import { getApiUsage } from '../models/ExternalApiUsage.js'
import { SyncRun } from '../models/SyncRun.js'
import { sources } from '../services/sources/index.js'
import { runSync } from '../services/sync.service.js'

export async function syncStatus(req, res) {
  const [runs, samRequestsToday] = await Promise.all([
    SyncRun.find().sort({ startedAt: -1 }).limit(25),
    getApiUsage('sam_gov'),
  ])
  res.json({
    data: {
      sources: Object.values(sources).map((source) => ({
        key: source.key,
        label: source.label,
        configured: source.isConfigured(),
        intervalHours: source.intervalHours,
      })),
      quotas: { samGov: { used: samRequestsToday, limit: env.SAM_DAILY_REQUEST_LIMIT } },
      runs,
    },
  })
}

export function triggerSync(req, res) {
  const { source } = req.valid.params
  if (!sources[source].isConfigured()) {
    throw AppError.badRequest(`${sources[source].label} is not configured`)
  }
  // Syncs can take minutes, so respond immediately and let the run record report progress.
  runSync(source, { trigger: 'manual' }).catch((err) =>
    logger.error({ err, source }, 'Manual sync failed to start'),
  )
  res.status(202).json({ data: { source, status: 'started' } })
}
