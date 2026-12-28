import mongoose from 'mongoose'
import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { logger } from '../lib/logger.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Opportunity } from '../models/Opportunity.js'
import { SearchHistory } from '../models/SearchHistory.js'
import { SyncRun } from '../models/SyncRun.js'
import { hybridIds, rankForProfile } from './matching.service.js'
import { sources } from './sources/index.js'
import { enrichOpportunity } from './sync.service.js'

export const FAR_FUTURE = new Date('9999-12-31T00:00:00Z')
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

/** Aggregation form of the "closed" filter, for listings joined under `prefix` (e.g. "opportunity."). */
export function isClosedExpression(prefix = '') {
  const status = `$${prefix}status`
  const closeDate = `$${prefix}closeDate`
  return {
    $or: [
      { $eq: [status, 'closed'] },
      {
        $and: [
          { $eq: [status, 'open'] },
          { $eq: [{ $type: closeDate }, 'date'] },
          { $lt: [closeDate, startOfTodayUtc()] },
        ],
      },
    ],
  }
}

function profileSearchText(profile) {
  const terms = [profile.industry, ...profile.productsAndServices, ...profile.capabilities]
    .filter(Boolean)
    .join(' ')
    .trim()
  return terms || undefined
}

function filterMatch(filters) {
  const clauses = [statusFilter(filters.status)]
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
  return clauses.length === 1 ? clauses[0] : { $and: clauses }
}

export const LIST_PROJECTION = {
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

// Past dates (mostly stale forecast estimates) sort with "no deadline" rather than first.
const deadlineSort = () => ({
  $cond: [{ $gte: ['$closeDate', startOfTodayUtc()] }, '$closeDate', FAR_FUTURE],
})

const SORT_STAGES = {
  relevance: { score: -1, deadlineSort: 1 },
  deadline: { deadlineSort: 1, postedDate: -1 },
  newest: { postedDate: -1 },
}

/** Keyword (or unfiltered) search, paged in the database. */
async function keywordPage(filters, textSearch, sort) {
  const match = filterMatch(filters)
  if (textSearch) match.$text = { $search: textSearch }
  const sortStage = sort === 'relevance' && !textSearch ? SORT_STAGES.deadline : SORT_STAGES[sort]
  const skip = (filters.page - 1) * filters.limit

  const [result] = await Opportunity.aggregate([
    { $match: match },
    {
      $addFields: {
        deadlineSort: deadlineSort(),
        ...(textSearch && { score: { $meta: 'textScore' } }),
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
  return { items: result.items, total: result.total[0]?.count ?? 0 }
}

async function keywordIds(filters, textSearch, limit) {
  const rows = await Opportunity.aggregate([
    { $match: { ...filterMatch(filters), $text: { $search: textSearch } } },
    { $sort: { score: { $meta: 'textScore' }, _id: 1 } },
    { $limit: limit },
    { $project: { _id: 1 } },
  ])
  return rows.map((row) => row._id)
}

function sortInMemory(items, sort) {
  const time = (value, fallback) => (value ? new Date(value).getTime() : fallback)
  const today = startOfTodayUtc().getTime()
  if (sort === 'deadline') {
    const key = (item) => {
      const close = time(item.closeDate, Infinity)
      return close >= today ? close : Infinity
    }
    return [...items].sort((a, b) => key(a) - key(b))
  }
  if (sort === 'newest') {
    return [...items].sort((a, b) => time(b.postedDate, 0) - time(a.postedDate, 0))
  }
  return items
}

/**
 * SAM.gov posts a new notice each time a solicitation is reissued or moves to its next stage, so
 * one solicitation number can appear several times. Profile matches show only the latest notice,
 * ranked as highly as its best-ranked version.
 */
export function latestNotices(ranked) {
  const groups = new Map()
  const result = []
  for (const entry of ranked) {
    const { source, number, postedDate } = entry.item
    if (!number) {
      result.push(entry)
      continue
    }
    const key = `${source}:${number}`
    const group = groups.get(key)
    if (!group) {
      const first = { ...entry }
      groups.set(key, first)
      result.push(first)
      continue
    }
    group.rank = Math.max(group.rank, entry.rank)
    if (new Date(postedDate ?? 0) > new Date(group.item.postedDate ?? 0)) group.item = entry.item
  }
  return result
}

async function profilePage(filters, userId) {
  const profile = await BusinessProfile.findOne({ user: userId }).lean()
  if (!profile) throw AppError.badRequest('Create a business profile to search by your business')
  const sort = filters.sort ?? 'relevance'

  const { method, ranked: candidates } = await rankForProfile(profile, {
    match: filterMatch(filters),
    type: filters.type,
    query: filters.q,
    projection: LIST_PROJECTION,
    keywordFallback: async (projection) => {
      const textSearch = [filters.q, profileSearchText(profile)].filter(Boolean).join(' ')
      if (!textSearch) return []
      return Opportunity.aggregate([
        { $match: { ...filterMatch(filters), $text: { $search: textSearch } } },
        { $sort: { score: { $meta: 'textScore' }, _id: 1 } },
        { $limit: 400 },
        { $project: projection },
      ])
    },
  })

  const ranked = latestNotices(candidates)
  const ordered =
    sort === 'relevance'
      ? ranked.sort((a, b) => b.rank - a.rank).map((entry) => entry.item)
      : sortInMemory(
          ranked.map((entry) => entry.item),
          sort,
        )
  const skip = (filters.page - 1) * filters.limit
  return {
    items: ordered.slice(skip, skip + filters.limit),
    total: ordered.length,
    sort,
    searchMode: method,
  }
}

async function hybridPage(filters, userId) {
  const ids = await hybridIds(filters.q, {
    match: filterMatch(filters),
    type: filters.type,
    keywordIds: await keywordIds(filters, filters.q, 200),
    userId,
  })
  if (!ids) return null

  const skip = (filters.page - 1) * filters.limit
  const pageIds = ids.slice(skip, skip + filters.limit)
  const docs = await Opportunity.aggregate([
    { $match: { _id: { $in: pageIds.map((id) => new mongoose.Types.ObjectId(id)) } } },
    { $project: LIST_PROJECTION },
  ])
  const byId = new Map(docs.map((doc) => [doc.id, doc]))
  return {
    items: pageIds.map((id) => byId.get(id)).filter(Boolean),
    total: ids.length,
    sort: 'relevance',
    searchMode: 'hybrid',
  }
}

export async function searchOpportunities(filters, { userId, record = true } = {}) {
  let result
  if (filters.forProfile) {
    result = await profilePage(filters, userId)
  } else {
    const sort = filters.sort ?? (filters.q ? 'relevance' : 'deadline')
    if (filters.q && sort === 'relevance') result = await hybridPage(filters, userId)
    if (!result) {
      const page = await keywordPage(filters, filters.q, sort)
      result = { ...page, sort, searchMode: filters.q ? 'keyword' : 'browse' }
    }
  }

  if (record && userId && filters.page === 1 && (filters.q || filters.forProfile)) {
    const { page, limit, ...rest } = filters
    SearchHistory.create({
      user: userId,
      query: filters.q,
      filters: rest,
      resultCount: result.total,
    }).catch((err) => logger.warn({ err }, 'Failed to record search history'))
  }

  return {
    ...result,
    page: filters.page,
    limit: filters.limit,
    totalPages: Math.ceil(result.total / filters.limit),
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
