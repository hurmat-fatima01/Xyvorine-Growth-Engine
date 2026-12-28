import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

const DAY = 24 * 60 * 60 * 1000
const inDays = (days) => new Date(Date.now() + days * DAY)

const fixtures = [
  {
    source: 'grants_gov',
    sourceId: 'g-1',
    type: 'grant',
    status: 'open',
    title: 'Cybersecurity workforce training grant',
    agency: 'National Science Foundation',
    description: 'Supports cybersecurity education programs.',
    postedDate: inDays(-10),
    closeDate: inDays(20),
    detailsFetchedAt: new Date(),
  },
  {
    source: 'sam_gov',
    sourceId: 's-1',
    type: 'contract',
    status: 'open',
    title: 'Managed network security services',
    agency: 'Department of Defense',
    naicsCodes: ['541512'],
    location: { state: 'MD' },
    postedDate: inDays(-2),
    closeDate: inDays(5),
    detailsFetchedAt: new Date(),
  },
  {
    source: 'grants_gov',
    sourceId: 'g-2',
    type: 'grant',
    status: 'forecasted',
    title: 'Rural broadband planning grant',
    agency: 'Department of Agriculture',
    postedDate: inDays(-30),
    detailsFetchedAt: new Date(),
  },
  {
    source: 'grants_gov',
    sourceId: 'g-3',
    type: 'grant',
    status: 'open',
    title: 'Expired cybersecurity research grant',
    agency: 'National Science Foundation',
    postedDate: inDays(-90),
    closeDate: inDays(-1),
    detailsFetchedAt: new Date(),
  },
]

describe('opportunity search', { skip: !hasDatabase && 'MONGODB_URI not configured' }, () => {
  let app
  let agent
  let ids

  before(async () => {
    await connectTestDatabase()
    const { Opportunity } = await import('../src/models/Opportunity.js')
    const created = await Opportunity.insertMany(
      fixtures.map((item) => ({ ...item, lastSeenAt: new Date() })),
    )
    ids = Object.fromEntries(created.map((doc) => [doc.sourceId, doc.id]))

    const { createApp } = await import('../src/app.js')
    app = createApp()
    agent = request.agent(app)
    await agent
      .post('/api/auth/register')
      .send({ name: 'Searcher', email: 'search@example.com', password: 'Str0ngPassword' })
  })

  after(disconnectTestDatabase)

  const titles = (res) => res.body.data.items.map((item) => item.title)

  it('requires authentication', async () => {
    await request(app).get('/api/opportunities').expect(401)
  })

  it('lists active opportunities by deadline, excluding expired ones, with forecasts last', async () => {
    const res = await agent.get('/api/opportunities').expect(200)
    assert.deepEqual(titles(res), [
      'Managed network security services',
      'Cybersecurity workforce training grant',
      'Rural broadband planning grant',
    ])
    assert.equal(res.body.data.total, 3)
    assert.equal(res.body.data.sort, 'deadline')
  })

  it('searches by keyword with relevance ranking', async () => {
    const res = await agent.get('/api/opportunities').query({ q: 'cybersecurity' }).expect(200)
    assert.deepEqual(titles(res), ['Cybersecurity workforce training grant'])
    assert.equal(res.body.data.sort, 'relevance')
  })

  it('filters by type, NAICS prefix, state and agency', async () => {
    const byType = await agent.get('/api/opportunities').query({ type: 'contract' })
    assert.deepEqual(titles(byType), ['Managed network security services'])

    const byNaics = await agent.get('/api/opportunities').query({ naics: '5415' })
    assert.deepEqual(titles(byNaics), ['Managed network security services'])

    const byState = await agent.get('/api/opportunities').query({ state: 'md' })
    assert.equal(byState.body.data.total, 1)

    const byAgency = await agent.get('/api/opportunities').query({ agency: 'agriculture' })
    assert.deepEqual(titles(byAgency), ['Rural broadband planning grant'])
  })

  it('filters by closing window and by closed status', async () => {
    const closingSoon = await agent.get('/api/opportunities').query({ closingWithinDays: 7 })
    assert.deepEqual(titles(closingSoon), ['Managed network security services'])

    const closed = await agent.get('/api/opportunities').query({ status: 'closed' })
    assert.deepEqual(titles(closed), ['Expired cybersecurity research grant'])
  })

  it('paginates results', async () => {
    const res = await agent.get('/api/opportunities').query({ limit: 2, page: 2 })
    assert.equal(res.body.data.items.length, 1)
    assert.equal(res.body.data.totalPages, 2)
  })

  it('rejects invalid query parameters', async () => {
    const res = await agent
      .get('/api/opportunities')
      .query({ naics: 'abc', limit: 500 })
      .expect(400)
    const paths = res.body.error.details.map((d) => d.path)
    assert.ok(paths.includes('naics'))
    assert.ok(paths.includes('limit'))
  })

  it('requires a business profile for profile-based search, then uses it', async () => {
    await agent.get('/api/opportunities').query({ forProfile: 'true' }).expect(400)
    await agent.put('/api/profile').send({
      businessName: 'Shield Co',
      industry: 'Network security',
      productsAndServices: ['Managed security'],
    })
    const res = await agent.get('/api/opportunities').query({ forProfile: 'true' }).expect(200)
    assert.equal(res.body.data.items[0].title, 'Managed network security services')
  })

  it('records searches for the dashboard', async () => {
    const res = await agent.get('/api/opportunities/searches/recent').expect(200)
    const queries = res.body.data.searches.map((s) => s.query)
    assert.ok(queries.includes('cybersecurity'))
  })

  it('returns full details for one opportunity and 404 for unknown ids', async () => {
    const res = await agent.get(`/api/opportunities/${ids['s-1']}`).expect(200)
    assert.equal(res.body.data.opportunity.title, 'Managed network security services')
    assert.equal(res.body.data.opportunity.descriptionUrl, undefined)

    await agent.get('/api/opportunities/000000000000000000000000').expect(404)
    await agent.get('/api/opportunities/not-an-id').expect(400)
  })

  it('returns facets with type counts and agencies', async () => {
    const res = await agent.get('/api/opportunities/facets').expect(200)
    assert.deepEqual(res.body.data.types, { grant: 2, contract: 1 })
    assert.ok(res.body.data.agencies.some((a) => a.name === 'Department of Defense'))
    assert.ok(res.body.data.sources.some((s) => s.source === 'grants_gov'))
  })

  it('restricts sync administration to admins', async () => {
    await agent.get('/api/admin/sync').expect(403)
    await agent.post('/api/admin/sync/grants_gov').expect(403)
  })
})
