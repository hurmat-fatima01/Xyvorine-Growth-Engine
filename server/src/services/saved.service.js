import mongoose from 'mongoose'
import { AppError } from '../lib/AppError.js'
import { startOfTodayUtc } from '../lib/dates.js'
import { Opportunity } from '../models/Opportunity.js'
import { OpportunityAnalysis } from '../models/OpportunityAnalysis.js'
import { SavedOpportunity } from '../models/SavedOpportunity.js'
import { planSummaries } from './actionPlan.service.js'
import { fitSummaries } from './fit.service.js'
import { FAR_FUTURE, LIST_PROJECTION, isClosedExpression } from './opportunity.service.js'

const objectId = (id) => new mongoose.Types.ObjectId(String(id))

// Upcoming deadlines first, then listings without one, then closed listings.
const SORTS = {
  deadline: { closed: 1, deadlineSort: 1, createdAt: -1, _id: 1 },
  recent: { createdAt: -1, _id: 1 },
}

export async function saveOpportunity(userId, opportunityId) {
  if (!(await Opportunity.exists({ _id: opportunityId }))) {
    throw AppError.notFound('Opportunity not found')
  }
  const filter = { user: userId, opportunity: opportunityId }
  try {
    return await SavedOpportunity.findOneAndUpdate(
      filter,
      { $setOnInsert: filter },
      { upsert: true, returnDocument: 'after' },
    )
  } catch (err) {
    // Two concurrent saves can both try the insert; the loser reads the winner's record.
    if (err?.code === 11000) return SavedOpportunity.findOne(filter)
    throw err
  }
}

export async function removeSaved(userId, opportunityId) {
  await SavedOpportunity.deleteOne({ user: userId, opportunity: opportunityId })
}

/** Adds `saved: true|false` to each listing, for the bookmark toggle. */
export async function withSavedFlags(userId, items) {
  if (!items.length) return items
  const saved = await SavedOpportunity.find({
    user: userId,
    opportunity: { $in: items.map((item) => item.id) },
  })
    .select({ opportunity: 1 })
    .lean()
  const ids = new Set(saved.map((entry) => String(entry.opportunity)))
  return items.map((item) => ({ ...item, saved: ids.has(String(item.id)) }))
}

export async function isSaved(userId, opportunityId) {
  return Boolean(await SavedOpportunity.exists({ user: userId, opportunity: opportunityId }))
}

/**
 * The user's saved listings, each with where the user stands on it: fit check, whether an
 * analysis exists and action plan progress.
 */
export async function listSaved(userId, { sort = 'deadline', page = 1, limit = 20 } = {}) {
  const today = startOfTodayUtc()
  const [result] = await SavedOpportunity.aggregate([
    { $match: { user: objectId(userId) } },
    {
      $lookup: {
        from: Opportunity.collection.name,
        localField: 'opportunity',
        foreignField: '_id',
        as: 'opportunity',
        pipeline: [{ $project: { ...LIST_PROJECTION, _id: 1 } }],
      },
    },
    { $unwind: '$opportunity' },
    {
      $addFields: {
        closed: { $cond: [isClosedExpression('opportunity.'), 1, 0] },
        deadlineSort: {
          $cond: [
            { $gte: ['$opportunity.closeDate', today] },
            '$opportunity.closeDate',
            FAR_FUTURE,
          ],
        },
      },
    },
    { $sort: SORTS[sort] },
    {
      $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: 'count' }],
      },
    },
  ])

  const rows = result.items
  const opportunityIds = rows.map((row) => row.opportunity._id)
  const [fits, plans, analyses] = await Promise.all([
    fitSummaries(userId, opportunityIds),
    planSummaries(userId, opportunityIds),
    OpportunityAnalysis.find({ opportunity: { $in: opportunityIds } })
      .select({ opportunity: 1, generatedAt: 1 })
      .lean(),
  ])
  const analysedAt = new Map(analyses.map((a) => [String(a.opportunity), a.generatedAt]))

  const total = result.total[0]?.count ?? 0
  return {
    items: rows.map(({ _id, createdAt, opportunity: { _id: oppId, ...opportunity } }) => {
      const key = String(oppId)
      return {
        id: String(_id),
        savedAt: createdAt,
        opportunity: { ...opportunity, saved: true },
        fit: fits.get(key) ?? null,
        analysedAt: analysedAt.get(key) ?? null,
        plan: plans.get(key) ?? null,
      }
    }),
    total,
    sort,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  }
}
