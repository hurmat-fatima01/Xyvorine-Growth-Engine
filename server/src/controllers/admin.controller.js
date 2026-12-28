import { AppError } from '../lib/AppError.js'
import { logger } from '../lib/logger.js'
import * as adminService from '../services/admin.service.js'
import { sources } from '../services/sources/index.js'
import { runSync } from '../services/sync.service.js'

export async function overview(req, res) {
  res.json({ data: await adminService.getOverview(req.valid.query.days) })
}

export async function aiUsage(req, res) {
  res.json({ data: await adminService.getAiUsage(req.valid.query.days) })
}

export async function listUsers(req, res) {
  res.json({ data: await adminService.listUsers(req.valid.query) })
}

export async function updateUser(req, res) {
  const user = await adminService.updateUser(req.user, req.valid.params.userId, req.body)
  res.json({ data: { user } })
}

export async function data(req, res) {
  res.json({ data: await adminService.getDataStatus() })
}

export async function errors(req, res) {
  res.json({ data: await adminService.getErrors(req.valid.query) })
}

export async function syncStatus(req, res) {
  res.json({ data: await adminService.getSyncStatus() })
}

export async function triggerSync(req, res) {
  const { source } = req.valid.params
  if (!sources[source].isConfigured()) {
    throw AppError.badRequest(`${sources[source].label} is not configured`)
  }
  await adminService.recordSyncStarted(req.user, source)
  // Syncs can take minutes, so respond immediately and let the run record report progress.
  runSync(source, { trigger: 'manual' }).catch((err) =>
    logger.error({ err, source }, 'Manual sync failed to start'),
  )
  res.status(202).json({ data: { source, status: 'started' } })
}
