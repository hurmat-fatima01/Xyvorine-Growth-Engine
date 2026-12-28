import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'
import { embeddingsHandler, startFakeAiService } from './helpers/fakeAiService.js'

const DAY = 24 * 60 * 60 * 1000
const inDays = (days) => new Date(Date.now() + days * DAY)
const isoDay = (date) => date.toISOString().slice(0, 10)
const todayUtc = () => {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

const planTasks = [
  {
    title: 'Confirm SAM.gov registration',
    details: 'Registration can take weeks.',
    category: 'registration',
    daysBeforeDeadline: 21,
    sources: [1],
  },
  {
    title: 'Request the statement of work',
    details: 'It was attached to the notice.',
    category: 'documents',
    daysBeforeDeadline: 90,
    sources: [2],
  },
  {
    title: 'Submit the quote',
    details: 'Email it to the contracting officer.',
    category: 'submission',
    daysBeforeDeadline: 0,
    sources: [],
  },
]

describe('matching, fit checks and action plans', { skip: !hasDatabase && 'no database' }, () => {
  let ai
  let app
  let agent
  let Opportunity
  let embedPendingOpportunities
  const ids = {}

  before(async () => {
    ai = await startFakeAiService({
      '/v1/embeddings': embeddingsHandler,
      '/fit': () => ({
        fit: {
          level: 'possible',
          summary: 'The scope matches your services.',
          strengths: [{ text: 'Network security is your core service.', sources: [1] }],
          gaps: [],
          verify: ['Confirm the size standard.'],
        },
        sources: [{ id: 1, documentName: 'Opportunity listing' }],
        usage: [{ model: 'gemini-3.8-flash', inputTokens: 900, outputTokens: 150, calls: 1 }],
      }),
      '/action-plan': () => ({
        tasks: planTasks,
        sources: [{ id: 1, documentName: 'Opportunity listing' }],
        usage: [{ model: 'gemini-3.8-flash', inputTokens: 900, outputTokens: 400, calls: 1 }],
      }),
    })
    process.env.AI_SERVICE_URL = ai.url

    await connectTestDatabase()
    ;({ Opportunity } = await import('../src/models/Opportunity.js'))
    ;({ embedPendingOpportunities } = await import('../src/services/embedding.service.js'))

    const created = await Opportunity.insertMany(
      [
        {
          sourceId: 'cyber',
          type: 'contract',
          title: 'Managed network security services',
          description: 'Cyber defense and network monitoring for three Army bases.',
          naicsCodes: ['541512'],
          setAside: 'Small Business Set Aside - Total',
          location: { state: 'VA' },
          closeDate: inDays(30),
        },
        {
          sourceId: 'hubzone',
          type: 'contract',
          title: 'Cyber training for HUBZone firms',
          description: 'Cyber awareness training.',
          setAside: 'Historically Underutilized Business (HUBZone) Set-Aside (FAR 19.13)',
          closeDate: inDays(40),
        },
        {
          sourceId: 'roads',
          type: 'grant',
          title: 'State road safety program',
          description: 'Road safety planning for states.',
          applicantTypes: ['State governments'],
          closeDate: inDays(60),
        },
        {
          sourceId: 'closed',
          type: 'grant',
          status: 'closed',
          title: 'Closed broadband grant',
          closeDate: inDays(-10),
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
    await agent
      .post('/api/auth/register')
      .send({ name: 'Owner', email: 'match@example.com', password: 'Str0ngPassword' })
  })

  after(async () => {
    await disconnectTestDatabase()
    await ai.close()
  })

  describe('opportunity embeddings', () => {
    it('embeds active opportunities once and again only when their content changes', async () => {
      const first = await embedPendingOpportunities()
      assert.equal(first.embedded, 3)
      assert.equal(ai.callsTo('/v1/embeddings').at(-1).body.taskType, 'RETRIEVAL_DOCUMENT')

      const stored = await Opportunity.findById(ids.cyber).select('+embedding +embeddingHash')
      assert.equal(stored.embedding.length, 9)
      assert.equal(stored.toJSON().embedding, undefined)

      assert.equal((await embedPendingOpportunities()).embedded, 0)

      // Dates and contacts are not part of the embedded text.
      await Opportunity.updateOne({ _id: ids.cyber }, { closeDate: inDays(31) })
      assert.equal((await embedPendingOpportunities()).embedded, 0)
      await Opportunity.updateOne({ _id: ids.cyber }, { description: 'Updated scope: cyber.' })
      assert.equal((await embedPendingOpportunities()).embedded, 1)
    })

    it('drops embeddings of opportunities that have closed', async () => {
      await Opportunity.updateOne({ _id: ids.roads }, { status: 'closed' })
      const summary = await embedPendingOpportunities()
      assert.equal(summary.removed, 1)
      await Opportunity.updateOne({ _id: ids.roads }, { status: 'open' })
      await embedPendingOpportunities()
    })
  })

  describe('profile matching', () => {
    it('needs a business profile', async () => {
      await agent.get('/api/opportunities').query({ forProfile: 'true' }).expect(400)
      const res = await agent.get(`/api/opportunities/${ids.cyber}/match`).expect(200)
      assert.equal(res.body.data.match, null)
    })

    it('explains each match with rule checks', async () => {
      await agent
        .put('/api/profile')
        .send({
          businessName: 'Acme Cyber',
          industry: 'Cyber security',
          productsAndServices: ['Network security', 'Cyber training'],
          naicsCodes: ['541512'],
          location: { state: 'Virginia' },
        })
        .expect(200)

      const res = await agent.get(`/api/opportunities/${ids.cyber}/match`).expect(200)
      const { match } = res.body.data
      assert.deepEqual(
        match.reasons.map((r) => r.text),
        [
          'Uses NAICS 541512, which is in your profile',
          'Set aside for small businesses',
          'Work is in Virginia, where you are based',
        ],
      )
      // A handful of listings is too few for a relevance baseline, so only rules apply.
      assert.equal(match.method, 'rules')
      assert.equal(match.level, null)

      const hubzone = await agent.get(`/api/opportunities/${ids.hubzone}/match`)
      assert.equal(hubzone.body.data.match.level, 'weak')
      assert.equal(hubzone.body.data.match.reasons[0].tone, 'negative')
    })

    it('ranks listings that exclude the business last', async () => {
      const res = await agent
        .get('/api/opportunities')
        .query({ forProfile: 'true', type: 'contract' })
        .expect(200)
      const { items, searchMode } = res.body.data
      assert.equal(searchMode, 'keyword')
      assert.deepEqual(
        items.map((item) => item.title),
        ['Managed network security services', 'Cyber training for HUBZone firms'],
      )
      assert.equal(items[1].match.level, 'weak')
      assert.equal(items[0].applicantTypes, undefined)
    })

    it('falls back to keyword search when meaning-based search is unavailable', async () => {
      const res = await agent.get('/api/opportunities').query({ q: 'cyber' }).expect(200)
      assert.equal(res.body.data.searchMode, 'keyword')
      assert.equal(res.body.data.total, 2)
    })
  })

  describe('fit check', () => {
    it('is generated once per profile version and marked stale after profile edits', async () => {
      const url = `/api/opportunities/${ids.cyber}/fit`
      assert.equal((await agent.get(url).expect(200)).body.data.fit, null)

      const created = await agent.post(url).send({}).expect(200)
      const { fit } = created.body.data
      assert.equal(fit.level, 'possible')
      assert.equal(fit.stale, false)
      assert.equal(fit.profileHash, undefined)
      assert.equal(ai.callsTo('/fit').at(-1).body.profile.businessName, 'Acme Cyber')

      await agent.post(url).send({}).expect(200)
      assert.equal(ai.callsTo('/fit').length, 1)

      await agent.put('/api/profile').send({
        businessName: 'Acme Cyber',
        industry: 'Cyber security',
        productsAndServices: ['Network security'],
        certifications: ['HUBZone'],
      })
      assert.equal((await agent.get(url)).body.data.fit.stale, true)
      const refreshed = await agent.post(url).send({}).expect(200)
      assert.equal(refreshed.body.data.fit.stale, false)
      assert.equal(ai.callsTo('/fit').length, 2)
    })
  })

  describe('action plans', () => {
    const planUrl = () => `/api/opportunities/${ids.cyber}/plan`
    let tasks

    it('generates tasks with due dates counted back from the deadline', async () => {
      const empty = await agent.get(planUrl()).expect(200)
      assert.deepEqual(empty.body.data, { plan: null, tasks: [] })

      const res = await agent.post(planUrl()).send({}).expect(200)
      tasks = res.body.data.tasks
      assert.deepEqual(
        tasks.map((t) => t.title),
        planTasks.map((t) => t.title),
      )
      const close = (await Opportunity.findById(ids.cyber)).closeDate
      const deadline = Date.UTC(close.getUTCFullYear(), close.getUTCMonth(), close.getUTCDate())
      assert.equal(tasks[0].dueDate.slice(0, 10), isoDay(new Date(deadline - 21 * DAY)))
      // Ninety days before a deadline a month away has passed, so the task is due today.
      assert.equal(tasks[1].dueDate.slice(0, 10), isoDay(todayUtc()))
      assert.ok(tasks.every((t) => t.origin === 'ai' && !t.completedAt))
    })

    it('lets the owner add, complete, edit and delete tasks', async () => {
      const added = await agent
        .post(`${planUrl()}/tasks`)
        .send({ title: 'Call our bonding agent', dueDate: isoDay(inDays(5)) })
        .expect(201)
      const own = added.body.data.task
      assert.equal(own.origin, 'user')
      assert.equal(own.position, 3)

      const done = await agent
        .patch(`/api/tasks/${tasks[0].id}`)
        .send({ completed: true })
        .expect(200)
      assert.ok(done.body.data.task.completedAt)

      const edited = await agent
        .patch(`/api/tasks/${tasks[2].id}`)
        .send({ title: 'Submit the quote by email', dueDate: null })
        .expect(200)
      assert.equal(edited.body.data.task.dueDate, null)

      await agent.patch(`/api/tasks/${tasks[1].id}`).send({}).expect(400)
      await agent.delete(`/api/tasks/${tasks[1].id}`).expect(204)
      await agent.delete(`/api/tasks/${tasks[1].id}`).expect(404)
    })

    it('keeps completed and user-written tasks when the plan is regenerated', async () => {
      assert.deepEqual(ai.callsTo('/action-plan')[0].body.existingTasks, [])
      const res = await agent.post(planUrl()).send({}).expect(200)
      assert.deepEqual(ai.callsTo('/action-plan').at(-1).body.existingTasks, [
        'Confirm SAM.gov registration',
        'Call our bonding agent',
      ])
      const titles = res.body.data.tasks.map((t) => [t.title, t.origin, Boolean(t.completedAt)])
      assert.deepEqual(titles, [
        ['Confirm SAM.gov registration', 'ai', true],
        ['Request the statement of work', 'ai', false],
        ['Submit the quote', 'ai', false],
        ['Call our bonding agent', 'user', false],
      ])
      assert.deepEqual(
        res.body.data.tasks.map((t) => t.position),
        [0, 1, 2, 3],
      )
    })

    it('keeps plans and tasks private to their owner', async () => {
      const other = request.agent(app)
      await other
        .post('/api/auth/register')
        .send({ name: 'Other', email: 'other-plan@example.com', password: 'Str0ngPassword' })
      const plan = await other.get(planUrl()).expect(200)
      assert.equal(plan.body.data.plan, null)
      await other.patch(`/api/tasks/${tasks[0].id}`).send({ completed: false }).expect(404)
      await other.delete(`/api/tasks/${tasks[0].id}`).expect(404)
    })

    it('validates tasks and deletes the plan with its tasks', async () => {
      await agent.post(`${planUrl()}/tasks`).send({ title: '' }).expect(400)
      await agent.post(`${planUrl()}/tasks`).send({ title: 'x', dueDate: '05/01/2027' }).expect(400)
      await agent
        .post(`/api/opportunities/${'a'.repeat(24)}/plan/tasks`)
        .send({ title: 'x' })
        .expect(404)

      await agent.delete(planUrl()).expect(204)
      const res = await agent.get(planUrl()).expect(200)
      assert.deepEqual(res.body.data, { plan: null, tasks: [] })
    })
  })
})
