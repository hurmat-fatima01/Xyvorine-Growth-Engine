import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { logger } from '../lib/logger.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Opportunity } from '../models/Opportunity.js'
import { SearchHistory } from '../models/SearchHistory.js'
import { SyncRun } from '../models/SyncRun.js'
import { sources } from './sources/index.js'
import { enrichOpportunity } from './sync.service.js'

const FAR_FUTURE = new Date('9999-12-31T00:00:00Z')
const SNIPPET_LENGTH = 280
const DETAIL_FETCH_TIMEOUT_MS = 8_000

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function statusFilter(status) {
  const today = startOfTodayUtc()
  switch (status) {
    case 'open':
      return { status: 'open', $or: [{ closeDate: { $gte: today } }, { closeDate: null }] }
    case 'forecasted':
      return { status: 'forecasted' }
    case 'closed':
      return { $or: [{ status: 'closed' }, { status: 'open', closeDate: { $lt: today } }] }
    case 'all':
      return {}
    default:
      return {
        $or: [
          { status: 'forecasted' },
          { status: 'open', closeDate: { $gte: today } },
          { status: 'open', closeDate: null },
        ],
      }
  }
}

function profileSearchText(profile) {
  if (!profile) return undefined
  const terms = [profile.industry, ...profile.productsAndServices, ...profile.capabilities]
    .filter(Boolean)
    .join(' ')
    .trim()
  return terms || undefined
}

async function buildMatch(filters, userId) {
  const clauses = [statusFilter(filters.status)]
  let textSearch = filters.q

  if (filters.forProfile) {
    const profile = await BusinessProfile.findOne({ user: userId }).lean()
    if (!profile) throw AppError.badRequest('Create a business profile to search by your business')
    textSearch = [textSearch, profileSearchText(profile)].filter(Boolean).join(' ') || undefined
  }

  if (filters.type) clauses.push({ type: filters.type })
  if (filters.naics) clauses.push({ naicsCodes: { $regex: `^${filters.naics}` } })
  if (filters.agency) {
    clauses.push({ agency: { $regex: escapeRegex(filters.agency), $options: 'i' } })
  }
  if (filters.state) {
    clauses.push({ 'location.state': { $regex: `^${escapeRegex(filters.state)}$`, $options: 'i' } })
  }
  if (filters.closingWithinDays) {
    clauses.push({
      closeDate: {
        $gte: startOfTodayUtc(),
        $lte: new Date(startOfTodayUtc().getTime() + filters.closingWithinDays * DAY_MS),
      },
    })
  }
  if (filters.postedWithinDays) {
    clauses.push({ postedDate: { $gte: new Date(Date.now() - filters.postedWithinDays * DAY_MS) } })
  }

  const match = clauses.length === 1 ? clauses[0] : { $and: clauses }
  if (textSearch) match.$text = { $search: textSearch }
  return { match, hasText: Boolean(textSearch) }
}

const LIST_PROJECTION = {
  _id: 0,
  id: { $toString: '$_id' },
  source: 1,
  type: 1,
  noticeType: 1,
  status: 1,
  title: 1,
  number: 1,
  agency: 1,
  office: 1,
  postedDate: 1,
  closeDate: 1,
  naicsCodes: 1,
  setAside: 1,
  location: 1,
  award: 1,
  snippet: { $substrCP: [{ $ifNull: ['$description', ''] }, 0, SNIPPET_LENGTH] },
}

export async function searchOpportunities(filters, { userId } = {}) {
  const { match, hasText } = await buildMatch(filters, userId)
  const sort = filters.sort ?? (hasText ? 'relevance' : 'deadline')

  const sortStage = {
    relevance: hasText ? { score: -1, deadlineSort: 1 } : { deadlineSort: 1 },
    deadline: { deadlineSort: 1, postedDate: -1 },
    newest: { postedDate: -1 },
  }[sort]

  const skip = (filters.page - 1) * filters.limit
  const [result] = await Opportunity.aggregate([
    { $match: match },
    {
      $addFields: {
        // Past dates (mostly stale forecast estimates) sort with "no deadline" rather than first.
        deadlineSort: {
          $cond: [{ $gte: ['$closeDate', startOfTodayUtc()] }, '$closeDate', FAR_FUTURE],
        },
        ...(hasText && { score: { $meta: 'textScore' } }),
      },
    },
    { $sort: { ...sortStage, _id: 1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: filters.limit }, { $project: LIST_PROJECTION }],
        total: [{ $count: 'count' }],
      },
    },
  ])

  const total = result.total[0]?.count ?? 0

  if (userId && filters.page === 1 && (filters.q || filters.forProfile)) {
    const { page, limit, ...rest } = filters
    SearchHistory.create({
      user: userId,
      query: filters.q,
      filters: rest,
      resultCount: total,
    }).catch((err) => logger.warn({ err }, 'Failed to record search history'))
  }

  return {
    items: result.items,
    page: filters.page,
    limit: filters.limit,
    total,
    totalPages: Math.ceil(total / filters.limit),
    sort,
  }
}

export async function getOpportunity(id) {
  const opportunity = await Opportunity.findById(id).select('+descriptionUrl')
  if (!opportunity) throw AppError.notFound('Opportunity not found')

  if (!opportunity.detailsFetchedAt) {
    try {
      const enriched = await Promise.race([
        enrichOpportunity(opportunity),
        new Promise((resolve) => setTimeout(resolve, DETAIL_FETCH_TIMEOUT_MS, null)),
      ])
      if (enriched) return enriched
    } catch (err) {
      logger.warn({ err, opportunityId: id }, 'Could not fetch opportunity details')
    }
  }
  return opportunity
}

export async function getFacets() {
  const active = statusFilter('active')
  const [byType, agencies, syncs] = await Promise.all([
    Opportunity.aggregate([{ $match: active }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
    Opportunity.aggregate([
      { $match: { ...active, agency: { $nin: [null, ''] } } },
      { $group: { _id: '$agency', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 40 },
    ]),
    Promise.all(
      Object.values(sources).map(async (source) => {
        const last = await SyncRun.findOne({ source: source.key, status: 'succeeded' })
          .sort({ startedAt: -1 })
          .lean()
        return {
          source: source.key,
          label: source.label,
          configured: source.isConfigured(),
          lastSyncedAt: last?.finishedAt ?? null,
        }
      }),
    ),
  ])

  return {
    types: Object.fromEntries(byType.map(({ _id, count }) => [_id, count])),
    agencies: agencies.map(({ _id, count }) => ({ name: _id, count })),
    sources: syncs,
  }
}

export async function recentSearches(userId, limit = 10) {
  return SearchHistory.find({ user: userId }).sort({ createdAt: -1 }).limit(limit)
}
