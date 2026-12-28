import { env } from '../../config/env.js'
import { DAY_MS, formatUsDate, parseIsoDate } from '../../lib/dates.js'
import { htmlToText } from '../../lib/html.js'
import { fetchJson } from '../../lib/http.js'
import { logger } from '../../lib/logger.js'
import { reserveApiCall } from '../../models/ExternalApiUsage.js'

const SEARCH_URL = 'https://api.sam.gov/opportunities/v2/search'
const PAGE_SIZE = 1000
// Presolicitation, solicitation, combined synopsis/solicitation, sources sought, special notice.
const NOTICE_TYPES = 'p,o,k,r,s'
const EXCLUDED_NOTICE_TYPES = /award notice|justification|sale of surplus|intent to bundle/i

const toDay = (date) => date.toISOString().slice(0, 10)
const fromDay = (day) => new Date(`${day}T00:00:00.000Z`)
const shiftDay = (day, days) => toDay(new Date(fromDay(day).getTime() + days * DAY_MS))
const maxDay = (a, b) => (a > b ? a : b)

// Personal SAM.gov keys have a small daily quota, so every call is reserved against it first.
async function reserve() {
  const allowed = await reserveApiCall('sam_gov', env.SAM_DAILY_REQUEST_LIMIT)
  if (!allowed) logger.warn('SAM.gov daily request quota reached')
  return allowed
}

function withApiKey(url) {
  const parsed = new URL(url)
  parsed.searchParams.set('api_key', env.SAM_API_KEY)
  return parsed.toString()
}

function splitPath(path) {
  const parts = (path ?? '')
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean)
  return { agency: parts[0], office: parts.length > 1 ? parts.at(-1) : undefined }
}

export function normalizeNotice(notice) {
  const { agency, office } = splitPath(notice.fullParentPathName)
  const place = notice.placeOfPerformance ?? {}
  const naicsCodes = [...new Set([...(notice.naicsCodes ?? []), notice.naicsCode].filter(Boolean))]

  return {
    source: 'sam_gov',
    sourceId: notice.noticeId,
    type: 'contract',
    noticeType: notice.type,
    status: notice.active === 'Yes' ? 'open' : 'closed',
    title: notice.title?.trim(),
    number: notice.solicitationNumber,
    agency,
    office,
    postedDate: parseIsoDate(notice.postedDate),
    closeDate: parseIsoDate(notice.responseDeadLine),
    archiveDate: parseIsoDate(notice.archiveDate),
    naicsCodes: naicsCodes.map(String),
    setAside: notice.typeOfSetAsideDescription || undefined,
    location: {
      city: place.city?.name,
      state: place.state?.code ?? place.state?.name,
      country: place.country?.code,
      postalCode: place.zip,
    },
    contacts: (notice.pointOfContact ?? [])
      .map((poc) => ({ name: poc.fullName, title: poc.title, email: poc.email, phone: poc.phone }))
      .filter((poc) => poc.name || poc.email),
    documents: (notice.resourceLinks ?? []).map((url, index) => ({
      name: `Attachment ${index + 1}`,
      url,
    })),
    // uiLink points at the signed-in workspace view; this is the public notice page.
    sourceUrl: `https://sam.gov/opp/${notice.noticeId}/view`,
    descriptionUrl: notice.description?.startsWith('http') ? notice.description : undefined,
  }
}

// SAM.gov's "offset" is a page index, not a record offset. Results come newest first, so a
// window only gains notices at the top: resuming at a saved page repeats items, never skips them.
async function* readWindow(window, pages) {
  let { page } = window
  while (pages.left > 0) {
    if (!(await reserve())) {
      pages.left = 0
      break
    }
    pages.left -= 1

    const url = new URL(SEARCH_URL)
    url.search = new URLSearchParams({
      api_key: env.SAM_API_KEY,
      postedFrom: formatUsDate(fromDay(window.from)),
      postedTo: formatUsDate(fromDay(window.to)),
      ptype: NOTICE_TYPES,
      limit: String(PAGE_SIZE),
      offset: String(page),
    }).toString()

    const data = await fetchJson(url.toString(), { timeoutMs: 90_000, retries: 1 })
    const notices = data.opportunitiesData ?? []
    page += 1

    const items = notices
      .filter((notice) => !EXCLUDED_NOTICE_TYPES.test(notice.type ?? ''))
      .map(normalizeNotice)
      .filter((item) => item.sourceId && item.title)
    if (items.length) yield items

    if (notices.length < PAGE_SIZE || page * PAGE_SIZE >= Number(data.totalRecords ?? 0)) {
      return { from: window.from, to: window.to, page, done: true }
    }
  }
  return { from: window.from, to: window.to, page, done: false }
}

export const samGov = {
  key: 'sam_gov',
  label: 'SAM.gov',
  isConfigured: () => Boolean(env.SAM_API_KEY),
  intervalHours: 24,
  fullSnapshot: false,
  enrichDuringSync: false,

  // The daily quota cannot cover the whole lookback window at once. Each run first reads what
  // was posted since the last run, then spends any remaining pages filling in older notices.
  // Progress is kept in context.cursor and stored with the sync run.
  async *fetchAll(context = {}) {
    const today = toDay(new Date())
    const earliest = toDay(new Date(Date.now() - env.SAM_SYNC_LOOKBACK_DAYS * DAY_MS))
    const previous = context.cursor ?? {}
    const pages = { left: env.SAM_MAX_PAGES_PER_SYNC }

    let backfill = previous.backfill ?? null
    if (backfill) {
      backfill = { ...backfill, from: maxDay(backfill.from, earliest) }
      if (backfill.from > backfill.to) backfill = null
    }

    // Overlap one day so notices published late on the last synced day are not missed.
    const forwardFrom = previous.syncedThrough
      ? maxDay(shiftDay(previous.syncedThrough, -1), earliest)
      : earliest
    const forward = yield* readWindow({ from: forwardFrom, to: today, page: 0 }, pages)
    if (!forward.done) {
      // Newest first, so the unread part of a merged window starts where the forward read stopped.
      backfill = { from: backfill?.from ?? forward.from, to: today, page: forward.page }
    }

    if (backfill && pages.left > 0) {
      const result = yield* readWindow(backfill, pages)
      backfill = result.done ? null : { from: result.from, to: result.to, page: result.page }
    }

    context.cursor = { syncedThrough: today, backfill }
  },

  async fetchDetails(opportunity) {
    if (!opportunity.descriptionUrl || !(await reserve())) return null
    const data = await fetchJson(withApiKey(opportunity.descriptionUrl), {
      timeoutMs: 30_000,
      retries: 0,
    })
    return { description: htmlToText(data?.description) }
  },
}
