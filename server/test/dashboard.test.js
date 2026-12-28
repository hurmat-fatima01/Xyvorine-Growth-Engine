import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'
import { startFakeAiService } from './helpers/fakeAiService.js'

const DAY = 24 * 60 * 60 * 1000
const inDays = (days) => new Date(Date.now() + days * DAY)
const isoDay = (date) => date.toISOString().slice(0, 10)

const profile = {
  businessName: 'Acme Cyber',
  industry: 'Cybersecurity',
  productsAndServices: ['Network security monitoring'],
  naicsCodes: ['541512'],
}

describe('saved opportunities and dashboard', { skip: !hasDatabase && 'no database' }, () => {
  let ai
  let app
  let agent
  let other
  let models
  const ids = {}

  before(async () => {
    // No embeddings route, so profile ranking uses its keyword fallback.
    ai = await startFakeAiService({})
    process.env.AI_SERVICE_URL = ai.url

    await connectTestDatabase()
    const [{ Opportunity }, { OpportunityAnalysis }, { OpportunityFit }, { Conversation }] =
      await Promise.all([
        import('../src/models/Opportunity.js'),
        import('../src/models/OpportunityAnalysis.js'),
        import('../src/models/OpportunityFit.js'),
        import('../src/models/Conversation.js'),
      ])
    models = { Opportunity, OpportunityAnalysis, OpportunityFit, Conversation }

    const created = await Opportunity.insertMany(
      [
        {
          sourceId: 'soon',
          type: 'contract',
          title: 'Managed network security services',
          description: 'Network security monitoring for a federal agency.',
          naicsCodes: ['541512'],
          closeDate: inDays(10),
        },
        {
          sourceId: 'later',
          type: 'grant',
          title: 'Cybersecurity workforce grant',
          description: 'Cybersecurity training programs.',
          closeDate: inDays(40),
        },
        {
          sourceId: 'forecast',
          type: 'grant',
          status: 'forecasted',
          title: 'Rural broadband planning grant',
          description: 'Broadband planning.',
        },
        {
          sourceId: 'closed',
          type: 'contract',
          title: 'Expired network security contract',
          description: 'Network security monitoring.',
          closeDate: inDays(-5),
        },
      ].map((item) => ({
        source: 'sam_gov',
        status: 'open',
        lastSeenAt: new Date(),
        detailsFetchedAt: new Date(),
        ...item,
      })),
    )
    for (const doc of created) ids[doc.sourceId] = doc.id

    const { createApp } = await import('../src/app.js')
    app = createApp()
    agent = request.agent(app)
    other = request.agent(app)
    await agent
      .post('/api/auth/register')
      .send({ name: 'Owner', email: 'saved@example.com', password: 'Str0ngPassword' })
    await other
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'other@example.com', password: 'Str0ngPassword' })
  })

  after(async () => {
    await disconnectTestDatabase()
    await ai.close()
  })

  const titles = (items) => items.map((item) => item.opportunity?.title ?? item.title)

  describe('saved opportunities', () => {
    it('requires authentication', async () => {
      await request(app).get('/api/saved').expect(401)
      await request(app).put(`/api/saved/${ids.soon}`).expect(401)
    })

    it('saves idempotently and rejects unknown or invalid listings', async () => {
      const first = await agent.put(`/api/saved/${ids.soon}`).expect(200)
      const again = await agent.put(`/api/saved/${ids.soon}`).expect(200)
      assert.equal(first.body.data.saved.savedAt, again.body.data.saved.savedAt)

      await agent.put('/api/saved/0123456789abcdef01234567').expect(404)
      await agent.put('/api/saved/not-an-id').expect(400)
    })

    it('lists upcoming deadlines first, then listings without one, then closed ones', async () => {
      for (const key of ['closed', 'forecast', 'later']) {
        await agent.put(`/api/saved/${ids[key]}`).expect(200)
      }

      const byDeadline = await agent.get('/api/saved').expect(200)
      assert.deepEqual(titles(byDeadline.body.data.items), [
        'Managed network security services',
        'Cybersecurity workforce grant',
        'Rural broadband planning grant',
        'Expired network security contract',
      ])
      assert.equal(byDeadline.body.data.total, 4)
      assert.ok(byDeadline.body.data.items.every((item) => item.opportunity.saved))

      const recent = await agent.get('/api/saved').query({ sort: 'recent', limit: 2 }).expect(200)
      assert.deepEqual(titles(recent.body.data.items), [
        'Cybersecurity workforce grant',
        'Rural broadband planning grant',
      ])
      assert.equal(recent.body.data.totalPages, 2)
    })

    it('shows the fit check, analysis and plan progress for each saved listing', async () => {
      const user = (await agent.get('/api/auth/me')).body.data.user
      await models.OpportunityFit.create({
        user: user.id,
        opportunity: ids.soon,
        profileHash: 'an-older-profile',
        level: 'possible',
        fit: { summary: 'Scope matches.' },
        generatedAt: new Date(),
      })
      await models.OpportunityAnalysis.create({
        opportunity: ids.soon,
        analysis: { summary: 'Network monitoring.' },
        generatedBy: user.id,
        generatedAt: new Date(),
      })
      const firstTask = await agent
        .post(`/api/opportunities/${ids.soon}/plan/tasks`)
        .send({ title: 'Register in SAM.gov', dueDate: isoDay(inDays(3)) })
        .expect(201)
      await agent
        .post(`/api/opportunities/${ids.soon}/plan/tasks`)
        .send({ title: 'Draft the technical volume', dueDate: isoDay(inDays(6)) })
        .expect(201)
      await agent
        .patch(`/api/tasks/${firstTask.body.data.task.id}`)
        .send({ completed: true })
        .expect(200)

      const res = await agent.get('/api/saved').expect(200)
      const [soon, later] = res.body.data.items
      assert.equal(soon.fit.level, 'possible')
      assert.equal(soon.fit.stale, true)
      assert.ok(soon.analysedAt)
      assert.equal(soon.plan.total, 2)
      assert.equal(soon.plan.completed, 1)
      assert.equal(soon.plan.next.title, 'Draft the technical volume')
      assert.equal(later.fit, null)
      assert.equal(later.analysedAt, null)
      assert.equal(later.plan, null)
    })

    it('marks saved listings in search results and on the detail page', async () => {
      const search = await agent.get('/api/opportunities').query({ status: 'all' }).expect(200)
      const flags = Object.fromEntries(search.body.data.items.map((i) => [i.title, i.saved]))
      assert.equal(flags['Managed network security services'], true)

      const detail = await agent.get(`/api/opportunities/${ids.soon}`).expect(200)
      assert.equal(detail.body.data.saved, true)

      const otherSearch = await other.get('/api/opportunities').expect(200)
      assert.ok(otherSearch.body.data.items.every((item) => item.saved === false))
      const otherSaved = await other.get('/api/saved').expect(200)
      assert.equal(otherSaved.body.data.total, 0)
    })

    it('removes a saved listing but keeps its action plan', async () => {
      await agent.delete(`/api/saved/${ids.soon}`).expect(204)
      await agent.delete(`/api/saved/${ids.soon}`).expect(204)

      const res = await agent.get('/api/saved').expect(200)
      assert.equal(res.body.data.total, 3)
      const plan = await agent.get(`/api/opportunities/${ids.soon}/plan`).expect(200)
      assert.equal(plan.body.data.tasks.length, 2)
      const detail = await agent.get(`/api/opportunities/${ids.soon}`).expect(200)
      assert.equal(detail.body.data.saved, false)
    })
  })

  describe('dashboard', () => {
    it('requires authentication', async () => {
      await request(app).get('/api/dashboard').expect(401)
    })

    it('summarises saved listings, pending tasks, plans and recent searches', async () => {
      await agent
        .post(`/api/opportunities/${ids.later}/plan/tasks`)
        .send({ title: 'Read the funding notice' })
        .expect(201)
      await agent
        .post(`/api/opportunities/${ids.later}/plan/tasks`)
        .send({ title: 'Confirm eligibility', dueDate: isoDay(inDays(-1)) })
        .expect(201)
      await agent
        .post(`/api/opportunities/${ids.closed}/plan/tasks`)
        .send({ title: 'Task for a closed listing', dueDate: isoDay(inDays(-2)) })
        .expect(201)
      await agent.get('/api/opportunities').query({ q: 'network' }).expect(200)

      const res = await agent.get('/api/dashboard').expect(200)
      const { data } = res.body

      assert.equal(data.profile, null)
      assert.equal(data.saved.total, 3)
      assert.equal(data.saved.items[0].opportunity.title, 'Cybersecurity workforce grant')

      // Overdue first, then by due date, undated last; tasks for closed listings are left out.
      assert.deepEqual(
        data.tasks.items.map((task) => task.title),
        ['Confirm eligibility', 'Draft the technical volume', 'Read the funding notice'],
      )
      assert.equal(data.tasks.total, 3)
      assert.equal(data.tasks.overdue, 1)
      assert.equal(data.tasks.dueThisWeek, 1)
      assert.equal(data.tasks.items[1].opportunity.title, 'Managed network security services')

      assert.equal(data.plans.total, 3)
      const soonPlan = data.plans.items.find(
        (plan) => plan.opportunity.title === 'Managed network security services',
      )
      assert.equal(soonPlan.completed, 1)
      assert.equal(soonPlan.total, 2)

      assert.equal(data.recentSearches[0].query, 'network')
    })

    it('lists recent AI work grouped by listing, newest first', async () => {
      const user = (await agent.get('/api/auth/me')).body.data.user
      await models.Conversation.create({
        user: user.id,
        opportunity: ids.later,
        messages: [
          { role: 'user', content: 'Who can apply?' },
          { role: 'assistant', content: 'Small businesses.' },
        ],
      })

      const res = await agent.get('/api/dashboard').expect(200)
      const [latest, earlier] = res.body.data.recentAnalyses
      assert.equal(latest.opportunity.title, 'Cybersecurity workforce grant')
      assert.deepEqual(latest.work, [{ kind: 'assistant', at: latest.work[0].at, questions: 1 }])
      assert.equal(earlier.opportunity.title, 'Managed network security services')
      assert.deepEqual(earlier.work.map((work) => work.kind).sort(), ['analysis', 'fit'])

      const otherDashboard = await other.get('/api/dashboard').expect(200)
      assert.deepEqual(otherDashboard.body.data.recentAnalyses, [])
      assert.deepEqual(otherDashboard.body.data.tasks.items, [])
    })

    it('recommends listings for the business profile without recording a search', async () => {
      await agent.get('/api/dashboard/recommendations').expect(400)
      await agent.put('/api/profile').send(profile).expect(200)

      const before = (await agent.get('/api/opportunities/searches/recent')).body.data.searches
      const res = await agent.get('/api/dashboard/recommendations').expect(200)
      const { items, searchMode } = res.body.data
      assert.equal(searchMode, 'keyword')
      assert.ok(items.length > 0)
      assert.ok(items.length <= 5)
      assert.equal(items[0].title, 'Managed network security services')
      assert.ok(items.every((item) => item.match && item.match.level !== 'weak'))
      assert.ok(items.every((item) => typeof item.saved === 'boolean'))
      assert.ok(!items.some((item) => item.title === 'Expired network security contract'))

      const afterSearches = (await agent.get('/api/opportunities/searches/recent')).body.data
        .searches
      assert.equal(afterSearches.length, before.length)
    })

    it('ranks again as soon as the profile changes', async () => {
      await agent
        .put('/api/profile')
        .send({ ...profile, productsAndServices: ['Broadband planning'], naicsCodes: [] })
        .expect(200)
      const res = await agent.get('/api/dashboard/recommendations').expect(200)
      assert.ok(res.body.data.items.some((item) => item.title === 'Rural broadband planning grant'))
    })
  })
})
