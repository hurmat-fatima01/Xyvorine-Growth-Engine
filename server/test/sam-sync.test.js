import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

process.env.SAM_API_KEY = 'test-sam-key'
process.env.SAM_MAX_PAGES_PER_SYNC = '2'
process.env.SAM_DAILY_REQUEST_LIMIT = '4'
process.env.SAM_SYNC_LOOKBACK_DAYS = '14'

const DAY = 24 * 60 * 60 * 1000
const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10)
const parseUs = (value) => {
  const [mm, dd, yyyy] = value.split('/')
  return `${yyyy}-${mm}-${dd}`
}

// 500 notices on each of the last five days, served newest first like the real API.
const notices = []
for (let offset = 0; offset > -5; offset -= 1) {
  for (let i = 0; i < 500; i += 1) {
    notices.push({
      noticeId: `n${-offset}-${i}`,
      title: `Notice ${-offset}-${i}`,
      type: 'Solicitation',
      postedDate: day(offset),
      active: 'Yes',
      fullParentPathName: 'GENERAL SERVICES ADMINISTRATION.PBS',
    })
  }
}

const requests = []
const realFetch = globalThis.fetch

function fakeSamSearch(url) {
  const params = new URL(url).searchParams
  requests.push(Object.fromEntries(params))
  const from = parseUs(params.get('postedFrom'))
  const to = parseUs(params.get('postedTo'))
  const matching = notices.filter((n) => n.postedDate >= from && n.postedDate <= to)
  // Like SAM.gov, "offset" is a page index.
  const limit = Number(params.get('limit'))
  const start = Number(params.get('offset')) * limit
  return Response.json({
    totalRecords: matching.length,
    opportunitiesData: matching.slice(start, start + limit),
  })
}

describe('SAM.gov incremental sync', { skip: !hasDatabase && 'MONGODB_URI not configured' }, () => {
  let runSync
  let Opportunity

  before(async () => {
    globalThis.fetch = async (url, options) =>
      String(url).startsWith('https://api.sam.gov/') ? fakeSamSearch(url) : realFetch(url, options)
    await connectTestDatabase()
    ;({ runSync } = await import('../src/services/sync.service.js'))
    ;({ Opportunity } = await import('../src/models/Opportunity.js'))
  })

  after(async () => {
    globalThis.fetch = realFetch
    await disconnectTestDatabase()
  })

  it('stops at the page budget and records where to continue', async () => {
    const run = await runSync('sam_gov')
    assert.equal(run.status, 'succeeded')
    assert.equal(run.fetched, 2000)
    assert.equal(requests.length, 2)
    assert.equal(requests[0].ptype, 'p,o,k,r,s')
    assert.deepEqual(run.cursor, {
      syncedThrough: day(0),
      backfill: { from: day(-14), to: day(0), page: 2 },
    })
  })

  it('reads new notices first, then finishes the backfill', async () => {
    const run = await runSync('sam_gov')
    assert.equal(run.status, 'succeeded')
    assert.equal(requests.length, 4)
    // Forward window overlaps the last synced day, so it starts yesterday.
    assert.equal(parseUs(requests[2].postedFrom), day(-1))
    assert.equal(requests[1].offset, '1')
    assert.equal(requests[3].offset, '2')
    assert.deepEqual(run.cursor, { syncedThrough: day(0), backfill: null })
    assert.equal(await Opportunity.countDocuments({ source: 'sam_gov' }), 2500)
  })

  it('keeps its place when the daily quota is used up', async () => {
    const run = await runSync('sam_gov')
    assert.equal(run.status, 'succeeded')
    assert.equal(run.fetched, 0)
    assert.equal(requests.length, 4)
    assert.deepEqual(run.cursor, {
      syncedThrough: day(0),
      backfill: { from: day(-1), to: day(0), page: 0 },
    })
  })
})
