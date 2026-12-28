import { env } from '../config/env.js'
import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { AiUsage } from '../models/AiUsage.js'
import { AuditEvent } from '../models/AuditEvent.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { ErrorEvent } from '../models/ErrorEvent.js'
import { getApiUsage } from '../models/ExternalApiUsage.js'
import { OPPORTUNITY_STATUSES, OPPORTUNITY_TYPES, Opportunity } from '../models/Opportunity.js'
import { OpportunityAnalysis } from '../models/OpportunityAnalysis.js'
import { SavedOpportunity } from '../models/SavedOpportunity.js'
import { SearchHistory } from '../models/SearchHistory.js'
import { SyncRun } from '../models/SyncRun.js'
import { Task } from '../models/Task.js'
import { User } from '../models/User.js'
import { sources } from './sources/index.js'

const ACTIVE_STATUSES = ['open', 'forecasted']
const USER_FIELDS = { name: 1, email: 1 }

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Periods cover whole UTC days, today included. */
function period(days) {
  return { days, since: new Date(startOfTodayUtc().getTime() - (days - 1) * DAY_MS) }
}

const dayOf = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}` } })

function eachDay({ since, days }) {
  return Array.from({ length: days }, (_, i) =>
    new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10),
  )
}

const userRef = (user) =>
  user ? { id: String(user._id), name: user.name, email: user.email } : null

async function aiTotals(match) {
  const [totals] = await AiUsage.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        requests: { $sum: 1 },
        failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        inputTokens: { $sum: '$inputTokens' },
        outputTokens: { $sum: '$outputTokens' },
        averageMs: { $avg: '$durationMs' },
      },
    },
  ])
  return {
    requests: totals?.requests ?? 0,
    failed: totals?.failed ?? 0,
    inputTokens: totals?.inputTokens ?? 0,
    outputTokens: totals?.outputTokens ?? 0,
    averageMs: totals?.averageMs ? Math.round(totals.averageMs) : null,
  }
}

async function aiDaily(range) {
  const rows = await AiUsage.aggregate([
    { $match: { createdAt: { $gte: range.since } } },
    {
      $group: {
        _id: dayOf('createdAt'),
        requests: { $sum: 1 },
        failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        inputTokens: { $sum: '$inputTokens' },
        outputTokens: { $sum: '$outputTokens' },
      },
    },
  ])
  const byDay = new Map(rows.map((row) => [row._id, row]))
  return eachDay(range).map((day) => ({
    day,
    requests: byDay.get(day)?.requests ?? 0,
    failed: byDay.get(day)?.failed ?? 0,
    inputTokens: byDay.get(day)?.inputTokens ?? 0,
    outputTokens: byDay.get(day)?.outputTokens ?? 0,
  }))
}

async function signupsDaily(range) {
  const rows = await User.aggregate([
    { $match: { createdAt: { $gte: range.since } } },
    { $group: { _id: dayOf('createdAt'), count: { $sum: 1 } } },
  ])
  const byDay = new Map(rows.map((row) => [row._id, row.count]))
  return eachDay(range).map((day) => ({ day, count: byDay.get(day) ?? 0 }))
}

/** Latest sign-ups, admin actions and sync runs, newest first. */
async function recentActivity(limit = 15) {
  const [signups, audits, syncs] = await Promise.all([
    User.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .select({ ...USER_FIELDS, createdAt: 1 })
      .lean(),
    AuditEvent.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('actor', USER_FIELDS)
      .populate('targetUser', USER_FIELDS)
      .lean(),
    SyncRun.find()
      .sort({ startedAt: -1 })
      .limit(limit)
      .select('source trigger status startedAt finishedAt upserted closed error')
      .lean(),
  ])
  return [
    ...signups.map((user) => ({ kind: 'signup', at: user.createdAt, user: userRef(user) })),
    ...audits.map((event) => ({
      kind: 'admin',
      at: event.createdAt,
      action: event.action,
      actor: userRef(event.actor),
      targetUser: userRef(event.targetUser),
      details: event.details,
    })),
    ...syncs.map((run) => ({
      kind: 'sync',
      at: run.startedAt,
      source: run.source,
      label: sources[run.source]?.label ?? run.source,
      trigger: run.trigger,
      status: run.status,
      upserted: run.upserted,
      closed: run.closed,
      error: run.error,
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
}

export async function getOverview(days) {
  const range = period(days)
  const inRange = { $gte: range.since }
  const [
    users,
    admins,
    disabled,
    withProfile,
    newUsers,
    activeUsers,
    searches,
    saves,
    tasksCompleted,
    ai,
    requestErrors,
    syncFailures,
    daily,
    signups,
    activity,
  ] = await Promise.all([
    User.estimatedDocumentCount(),
    User.countDocuments({ role: 'admin' }),
    User.countDocuments({ disabledAt: { $ne: null } }),
    BusinessProfile.estimatedDocumentCount(),
    User.countDocuments({ createdAt: inRange }),
    User.countDocuments({ lastLoginAt: inRange }),
    SearchHistory.countDocuments({ createdAt: inRange }),
    SavedOpportunity.countDocuments({ createdAt: inRange }),
    Task.countDocuments({ completedAt: inRange }),
    aiTotals({ createdAt: inRange }),
    ErrorEvent.countDocuments({ createdAt: inRange }),
    SyncRun.countDocuments({ status: 'failed', startedAt: inRange }),
    aiDaily(range),
    signupsDaily(range),
    recentActivity(),
  ])

  return {
    period: range,
    users: { total: users, admins, disabled, withProfile, new: newUsers, active: activeUsers },
    activity: { searches, saves, tasksCompleted },
    ai,
    errors: { requests: requestErrors, ai: ai.failed, sync: syncFailures },
    daily: daily.map((row, i) => ({ ...row, signups: signups[i].count })),
    recent: activity,
  }
}

export async function getAiUsage(days) {
  const range = period(days)
  const match = { createdAt: { $gte: range.since } }
  const [totals, byOperation, byModel, daily, topUsers] = await Promise.all([
    aiTotals(match),
    AiUsage.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$operation',
          requests: { $sum: 1 },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          averageMs: { $avg: '$durationMs' },
        },
      },
      { $sort: { requests: -1, _id: 1 } },
    ]),
    AiUsage.aggregate([
      { $match: match },
      { $unwind: '$models' },
      {
        $group: {
          _id: '$models.model',
          calls: { $sum: '$models.calls' },
          inputTokens: { $sum: '$models.inputTokens' },
          outputTokens: { $sum: '$models.outputTokens' },
        },
      },
      { $sort: { calls: -1, _id: 1 } },
    ]),
    aiDaily(range),
    AiUsage.aggregate([
      { $match: { ...match, user: { $ne: null } } },
      {
        $group: {
          _id: '$user',
          requests: { $sum: 1 },
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
        },
      },
      { $sort: { inputTokens: -1, requests: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: User.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'user',
          pipeline: [{ $project: USER_FIELDS }],
        },
      },
    ]),
  ])

  return {
    period: range,
    totals,
    byOperation: byOperation.map(({ _id, averageMs, ...row }) => ({
      operation: _id,
      ...row,
      averageMs: averageMs ? Math.round(averageMs) : null,
    })),
    byModel: byModel.filter((row) => row._id).map(({ _id, ...row }) => ({ model: _id, ...row })),
    daily,
    topUsers: topUsers.map(({ _id, user, ...row }) => ({
      user: userRef(user[0]) ?? { id: String(_id), name: 'Deleted user', email: null },
      ...row,
    })),
  }
}

const RECENT_WINDOW_DAYS = 30

export async function listUsers({ q, role, status, page, limit }) {
  const match = {}
  if (q) {
    const pattern = { $regex: escapeRegex(q), $options: 'i' }
    match.$or = [{ name: pattern }, { email: pattern }]
  }
  if (role) match.role = role
  if (status === 'disabled') match.disabledAt = { $ne: null }
  if (status === 'active') match.disabledAt = null

  const since = new Date(Date.now() - RECENT_WINDOW_DAYS * DAY_MS)
  const [result] = await User.aggregate([
    { $match: match },
    { $sort: { createdAt: -1, _id: 1 } },
    {
      $facet: {
        total: [{ $count: 'count' }],
        items: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $lookup: {
              from: BusinessProfile.collection.name,
              localField: '_id',
              foreignField: 'user',
              as: 'profile',
              pipeline: [{ $project: { businessName: 1 } }],
            },
          },
          {
            $lookup: {
              from: SavedOpportunity.collection.name,
              localField: '_id',
              foreignField: 'user',
              as: 'saved',
              pipeline: [{ $count: 'count' }],
            },
          },
          {
            $lookup: {
              from: AiUsage.collection.name,
              localField: '_id',
              foreignField: 'user',
              as: 'ai',
              pipeline: [
                { $match: { createdAt: { $gte: since } } },
                {
                  $group: {
                    _id: null,
                    requests: { $sum: 1 },
                    tokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
                  },
                },
              ],
            },
          },
          // Aggregation ignores select: false, so the fields returned are listed explicitly.
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              name: 1,
              email: 1,
              role: 1,
              createdAt: 1,
              lastLoginAt: 1,
              disabledAt: 1,
              businessName: { $first: '$profile.businessName' },
              savedCount: { $ifNull: [{ $first: '$saved.count' }, 0] },
              aiRequests: { $ifNull: [{ $first: '$ai.requests' }, 0] },
              aiTokens: { $ifNull: [{ $first: '$ai.tokens' }, 0] },
            },
          },
        ],
      },
    },
  ])

  const total = result.total[0]?.count ?? 0
  return {
    items: result.items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    recentWindowDays: RECENT_WINDOW_DAYS,
  }
}

/**
 * Changes a user's role or access. Admins cannot change their own account, so at least one
 * admin always remains and nobody can lock themselves out.
 */
export async function updateUser(actor, userId, { role, disabled }) {
  if (String(actor._id) === String(userId)) {
    throw AppError.badRequest('You cannot change your own role or access')
  }
  const user = await User.findById(userId)
  if (!user) throw AppError.notFound('User not found')

  const events = []
  if (role && role !== user.role) {
    events.push({ action: 'user.role_changed', details: { from: user.role, to: role } })
    user.role = role
  }
  if (disabled !== undefined && disabled !== Boolean(user.disabledAt)) {
    events.push({ action: disabled ? 'user.disabled' : 'user.enabled', details: {} })
    user.disabledAt = disabled ? new Date() : null
  }
  if (!events.length) return user

  await user.save()
  await AuditEvent.insertMany(
    events.map((event) => ({ ...event, actor: actor._id, targetUser: user._id })),
  )
  return user
}

export async function recordSyncStarted(actor, source) {
  await AuditEvent.create({ actor: actor._id, action: 'sync.started', details: { source } })
}

export async function getSyncStatus() {
  const [runs, samRequestsToday] = await Promise.all([
    SyncRun.find().sort({ startedAt: -1 }).limit(25),
    getApiUsage('sam_gov'),
  ])
  return {
    sources: Object.values(sources).map((source) => ({
      key: source.key,
      label: source.label,
      configured: source.isConfigured(),
      intervalHours: source.intervalHours,
    })),
    quotas: { samGov: { used: samRequestsToday, limit: env.SAM_DAILY_REQUEST_LIMIT } },
    runs,
  }
}

/** Listing counts. Each count is answered from an index, which keeps this fast on large data. */
export async function getDataStatus() {
  const today = startOfTodayUtc()
  const countByStatus = async (type) => {
    const [embedded, ...counts] = await Promise.all([
      Opportunity.countDocuments({
        type,
        status: { $in: ACTIVE_STATUSES },
        embeddedAt: { $gte: new Date(0) },
      }),
      ...OPPORTUNITY_STATUSES.map((status) => Opportunity.countDocuments({ type, status })),
    ])
    return { ...Object.fromEntries(OPPORTUNITY_STATUSES.map((s, i) => [s, counts[i]])), embedded }
  }

  const [byType, pastDeadline, analyses, sync] = await Promise.all([
    Promise.all(OPPORTUNITY_TYPES.map(countByStatus)),
    Opportunity.countDocuments({ status: 'open', closeDate: { $lt: today } }),
    OpportunityAnalysis.estimatedDocumentCount(),
    getSyncStatus(),
  ])

  const types = OPPORTUNITY_TYPES.map((type, i) => ({ type, ...byType[i] }))
  const active = types.reduce((sum, row) => sum + row.open + row.forecasted, 0)
  const embedded = types.reduce((sum, row) => sum + row.embedded, 0)
  return {
    opportunities: {
      types,
      total: types.reduce((sum, row) => sum + row.open + row.forecasted + row.closed, 0),
      active,
      // Open listings whose deadline passed but that the next sync has not closed yet.
      pastDeadline,
      embedded,
      awaitingEmbedding: Math.max(0, active - embedded),
      analyses,
    },
    sync,
  }
}

export async function getErrors({ days }) {
  const range = period(days)
  const [requests, ai, sync] = await Promise.all([
    ErrorEvent.find({ createdAt: { $gte: range.since } })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('user', USER_FIELDS)
      .lean(),
    AiUsage.find({ status: 'failed', createdAt: { $gte: range.since } })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('user', USER_FIELDS)
      .lean(),
    SyncRun.find({ status: 'failed', startedAt: { $gte: range.since } })
      .sort({ startedAt: -1 })
      .limit(25)
      .lean(),
  ])

  return {
    period: range,
    requests: requests.map((event) => ({
      id: String(event._id),
      at: event.createdAt,
      requestId: event.requestId,
      method: event.method,
      path: event.path,
      status: event.status,
      code: event.code,
      message: event.message,
      stack: event.stack ?? null,
      user: userRef(event.user),
    })),
    ai: ai.map((usage) => ({
      id: String(usage._id),
      at: usage.createdAt,
      operation: usage.operation,
      errorCode: usage.errorCode ?? null,
      durationMs: usage.durationMs ?? null,
      user: userRef(usage.user),
    })),
    sync: sync.map((run) => ({
      id: String(run._id),
      at: run.startedAt,
      source: run.source,
      label: sources[run.source]?.label ?? run.source,
      trigger: run.trigger,
      error: run.error ?? null,
    })),
  }
}
