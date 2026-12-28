import mongoose from 'mongoose'
import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { ActionPlan } from '../models/ActionPlan.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Conversation } from '../models/Conversation.js'
import { Opportunity } from '../models/Opportunity.js'
import { OpportunityAnalysis } from '../models/OpportunityAnalysis.js'
import { OpportunityFit } from '../models/OpportunityFit.js'
import { Task } from '../models/Task.js'
import { planSummaries } from './actionPlan.service.js'
import { profileHash } from './fit.service.js'
import {
  FAR_FUTURE,
  isClosedExpression,
  recentSearches,
  searchOpportunities,
} from './opportunity.service.js'
import { listSaved, withSavedFlags } from './saved.service.js'

const objectId = (id) => new mongoose.Types.ObjectId(String(id))

const SUMMARY_PROJECTION = { title: 1, type: 1, status: 1, agency: 1, closeDate: 1 }
const SECTION_SIZE = 5
const TASK_LIMIT = 8
// Each kind of AI work is read this deep before merging, so one busy kind cannot crowd out the rest.
const RECENT_PER_KIND = 10

async function opportunitySummaries(ids) {
  const docs = await Opportunity.find({ _id: { $in: ids } })
    .select(SUMMARY_PROJECTION)
    .lean()
  return new Map(docs.map(({ _id, ...doc }) => [String(_id), { id: String(_id), ...doc }]))
}

/** Unfinished tasks for listings that are still open, soonest due first. */
async function pendingTasks(userId) {
  const today = startOfTodayUtc()
  const weekEnd = new Date(today.getTime() + 7 * DAY_MS)
  const [result] = await Task.aggregate([
    { $match: { user: objectId(userId), completedAt: null } },
    {
      $lookup: {
        from: Opportunity.collection.name,
        localField: 'opportunity',
        foreignField: '_id',
        as: 'opportunity',
        pipeline: [{ $project: SUMMARY_PROJECTION }],
      },
    },
    { $unwind: '$opportunity' },
    { $match: { $expr: { $not: [isClosedExpression('opportunity.')] } } },
    { $addFields: { dueSort: { $ifNull: ['$dueDate', FAR_FUTURE] } } },
    { $sort: { dueSort: 1, 'opportunity.closeDate': 1, position: 1, _id: 1 } },
    {
      $facet: {
        items: [{ $limit: TASK_LIMIT }],
        counts: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              overdue: { $sum: { $cond: [{ $lt: ['$dueSort', today] }, 1, 0] } },
              dueThisWeek: {
                $sum: {
                  $cond: [
                    { $and: [{ $gte: ['$dueSort', today] }, { $lt: ['$dueSort', weekEnd] }] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ])

  const counts = result.counts[0] ?? { total: 0, overdue: 0, dueThisWeek: 0 }
  return {
    total: counts.total,
    overdue: counts.overdue,
    dueThisWeek: counts.dueThisWeek,
    items: result.items.map(({ _id, title, category, dueDate, opportunity }) => {
      const { _id: opportunityId, ...summary } = opportunity
      return {
        id: String(_id),
        title,
        category: category ?? null,
        dueDate: dueDate ?? null,
        opportunity: { id: String(opportunityId), ...summary },
      }
    }),
  }
}

async function recentPlans(userId) {
  const [plans, total] = await Promise.all([
    ActionPlan.find({ user: userId })
      .sort({ updatedAt: -1 })
      .limit(SECTION_SIZE)
      .select({ opportunity: 1 })
      .lean(),
    ActionPlan.countDocuments({ user: userId }),
  ])
  const ids = plans.map((plan) => plan.opportunity)
  const [summaries, opportunities] = await Promise.all([
    planSummaries(userId, ids),
    opportunitySummaries(ids),
  ])
  return {
    total,
    items: plans
      .map((plan) => {
        const key = String(plan.opportunity)
        return { ...summaries.get(key), opportunity: opportunities.get(key) }
      })
      .filter((plan) => plan.opportunity),
  }
}

/**
 * The user's own AI work, grouped by listing with the latest first: analyses they generated, fit
 * checks, generated action plans and assistant conversations.
 */
async function recentAnalyses(userId, profile) {
  const user = objectId(userId)
  const latest = (query, dateField) =>
    query
      .sort({ [dateField]: -1 })
      .limit(RECENT_PER_KIND)
      .lean()

  const [analyses, fits, plans, conversations] = await Promise.all([
    latest(
      OpportunityAnalysis.find({ generatedBy: user }).select('opportunity generatedAt'),
      'generatedAt',
    ),
    latest(
      OpportunityFit.find({ user }).select('opportunity level profileHash generatedAt'),
      'generatedAt',
    ),
    latest(
      ActionPlan.find({ user, generatedAt: { $ne: null } }).select('opportunity generatedAt'),
      'generatedAt',
    ),
    Conversation.aggregate([
      { $match: { user } },
      { $sort: { updatedAt: -1 } },
      { $limit: RECENT_PER_KIND },
      {
        $project: {
          opportunity: 1,
          updatedAt: 1,
          questions: {
            $size: { $filter: { input: '$messages', cond: { $eq: ['$$this.role', 'user'] } } },
          },
        },
      },
    ]),
  ])

  const digest = profile && profileHash(profile)
  const entries = [
    ...analyses.map((a) => ({ opportunity: a.opportunity, kind: 'analysis', at: a.generatedAt })),
    ...fits.map((f) => ({
      opportunity: f.opportunity,
      kind: 'fit',
      at: f.generatedAt,
      level: f.level,
      stale: f.profileHash !== digest,
    })),
    ...plans.map((p) => ({ opportunity: p.opportunity, kind: 'plan', at: p.generatedAt })),
    ...conversations
      .filter((c) => c.questions > 0)
      .map((c) => ({
        opportunity: c.opportunity,
        kind: 'assistant',
        at: c.updatedAt,
        questions: c.questions,
      })),
  ]

  const groups = new Map()
  for (const { opportunity, ...entry } of entries) {
    const key = String(opportunity)
    const group = groups.get(key) ?? { key, lastActivityAt: entry.at, work: [] }
    group.work.push(entry)
    if (entry.at > group.lastActivityAt) group.lastActivityAt = entry.at
    groups.set(key, group)
  }
  const newest = [...groups.values()]
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
    .slice(0, SECTION_SIZE)
  const opportunities = await opportunitySummaries(newest.map((group) => group.key))

  return newest
    .filter((group) => opportunities.has(group.key))
    .map((group) => ({
      opportunity: opportunities.get(group.key),
      lastActivityAt: group.lastActivityAt,
      work: group.work.sort((a, b) => b.at - a.at),
    }))
}

export async function getDashboard(userId) {
  const profile = await BusinessProfile.findOne({ user: userId })
  const [saved, tasks, plans, analyses, searches] = await Promise.all([
    listSaved(userId, { sort: 'deadline', limit: SECTION_SIZE }),
    pendingTasks(userId),
    recentPlans(userId),
    recentAnalyses(userId, profile),
    recentSearches(userId, SECTION_SIZE),
  ])
  return {
    profile,
    saved: { total: saved.total, items: saved.items },
    tasks,
    plans,
    recentAnalyses: analyses,
    recentSearches: searches,
  }
}

const RECOMMENDATION_TTL_MS = 10 * 60 * 1000
const RECOMMENDATION_POOL = 20
const MAX_CACHED_USERS = 500
const recommendations = new Map()

/**
 * The best-matching active listings for the user's profile. Ranking runs a vector search, so the
 * result is kept for a few minutes per user and recomputed as soon as the profile changes.
 */
export async function getRecommendations(userId) {
  const profile = await BusinessProfile.findOne({ user: userId }).select({ updatedAt: 1 }).lean()
  if (!profile) throw AppError.badRequest('Create a business profile to see recommendations')

  const key = String(userId)
  const version = profile.updatedAt.getTime()
  let entry = recommendations.get(key)
  if (!entry || entry.version !== version || entry.expiresAt < Date.now()) {
    entry = {
      version,
      expiresAt: Date.now() + RECOMMENDATION_TTL_MS,
      pending: searchOpportunities(
        {
          forProfile: true,
          status: 'active',
          sort: 'relevance',
          page: 1,
          limit: RECOMMENDATION_POOL,
        },
        { userId, record: false },
      ).then((result) => ({
        searchMode: result.searchMode,
        items: result.items.filter((item) => item.match?.level !== 'weak').slice(0, SECTION_SIZE),
        rankedAt: new Date(),
      })),
    }
    recommendations.delete(key)
    recommendations.set(key, entry)
    if (recommendations.size > MAX_CACHED_USERS) {
      recommendations.delete(recommendations.keys().next().value)
    }
    entry.pending.catch(() => {
      if (recommendations.get(key) === entry) recommendations.delete(key)
    })
  }

  const result = await entry.pending
  return { ...result, items: await withSavedFlags(userId, result.items) }
}
