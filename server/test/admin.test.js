import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import mongoose from 'mongoose'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (days) => new Date(Date.now() - days * DAY)
const password = 'Str0ngPassword'

describe('admin', { skip: !hasDatabase && 'no database' }, () => {
  let app
  let admin
  let member
  let models
  const users = {}

  async function register(agent, name, email) {
    const res = await agent.post('/api/auth/register').send({ name, email, password }).expect(201)
    return res.body.data.user
  }

  before(async () => {
    await connectTestDatabase()
    const imports = await Promise.all([
      import('../src/models/User.js'),
      import('../src/models/AiUsage.js'),
      import('../src/models/ErrorEvent.js'),
      import('../src/models/AuditEvent.js'),
      import('../src/models/Opportunity.js'),
      import('../src/models/SyncRun.js'),
    ])
    models = Object.assign({}, ...imports)

    const { createApp } = await import('../src/app.js')
    app = createApp()
    admin = request.agent(app)
    member = request.agent(app)
    users.admin = await register(admin, 'Ada Admin', 'admin@example.com')
    users.member = await register(member, 'Max Member', 'member@example.com')
    users.other = await register(request.agent(app), 'Olive Other', 'olive@example.com')
    await models.User.updateOne({ email: 'admin@example.com' }, { role: 'admin' })

    const usage = (operation, user, extra) => ({
      operation,
      user,
      status: 'succeeded',
      inputTokens: 1000,
      outputTokens: 200,
      durationMs: 4000,
      models: [{ model: 'gemini-3.8-flash', inputTokens: 1000, outputTokens: 200, calls: 1 }],
      ...extra,
    })
    await models.AiUsage.insertMany([
      usage('analysis', users.member.id),
      usage('chat', users.member.id),
      usage('chat', users.other.id, { status: 'failed', errorCode: 'AI_TIMEOUT', models: [] }),
      usage('embedding', undefined, {
        inputTokens: 5000,
        outputTokens: 0,
        models: [{ model: 'gemini-embedding-001', inputTokens: 5000, outputTokens: 0, calls: 1 }],
      }),
    ])
    // Outside the 7-day window.
    await models.AiUsage.collection.insertOne({
      ...usage('fit', new mongoose.Types.ObjectId(users.member.id)),
      createdAt: daysAgo(20),
    })

    await models.Opportunity.insertMany(
      [
        { sourceId: 'c1', type: 'contract', status: 'open', embeddedAt: new Date() },
        { sourceId: 'c2', type: 'contract', status: 'open', closeDate: daysAgo(3) },
        { sourceId: 'c3', type: 'contract', status: 'closed' },
        { sourceId: 'g1', type: 'grant', status: 'forecasted', embeddedAt: new Date() },
      ].map((item) => ({
        ...item,
        source: 'sam_gov',
        title: item.sourceId,
        lastSeenAt: new Date(),
      })),
    )
    await models.SyncRun.create({
      source: 'grants_gov',
      trigger: 'schedule',
      status: 'failed',
      startedAt: new Date(),
      error: 'Grants.gov responded with 503',
    })
  })

  after(disconnectTestDatabase)

  it('is restricted to administrators', async () => {
    await request(app).get('/api/admin/overview').expect(401)
    for (const path of ['overview', 'ai-usage', 'users', 'data', 'errors', 'sync']) {
      await member.get(`/api/admin/${path}`).expect(403)
    }
    await member.patch(`/api/admin/users/${users.other.id}`).send({ role: 'admin' }).expect(403)
  })

  it('summarises users, activity, AI usage and errors for the period', async () => {
    const res = await admin.get('/api/admin/overview').query({ days: 7 }).expect(200)
    const { data } = res.body

    assert.equal(data.users.total, 3)
    assert.equal(data.users.admins, 1)
    assert.equal(data.users.new, 3)
    assert.equal(data.ai.requests, 4)
    assert.equal(data.ai.failed, 1)
    assert.equal(data.ai.inputTokens, 8000)
    assert.equal(data.errors.ai, 1)
    assert.equal(data.errors.sync, 1)
    assert.equal(data.daily.length, 7)
    assert.equal(data.daily.at(-1).requests, 4)
    assert.equal(data.daily.at(-1).signups, 3)
    assert.ok(data.recent.some((event) => event.kind === 'signup'))
    assert.ok(data.recent.some((event) => event.kind === 'sync' && event.status === 'failed'))

    await admin.get('/api/admin/overview').query({ days: 12 }).expect(400)
  })

  it('breaks AI usage down by operation, model, day and user', async () => {
    const week = (await admin.get('/api/admin/ai-usage').query({ days: 7 }).expect(200)).body.data
    assert.equal(week.totals.requests, 4)
    const chat = week.byOperation.find((row) => row.operation === 'chat')
    assert.deepEqual([chat.requests, chat.failed], [2, 1])
    assert.deepEqual(
      week.byModel.map((row) => [row.model, row.calls]),
      [
        ['gemini-3.8-flash', 2],
        ['gemini-embedding-001', 1],
      ],
    )
    assert.equal(week.topUsers[0].user.email, 'member@example.com')
    assert.equal(week.topUsers[0].requests, 2)
    // Background embedding has no user and is not attributed to anyone.
    assert.equal(week.topUsers.length, 2)

    const month = (await admin.get('/api/admin/ai-usage').query({ days: 30 }).expect(200)).body.data
    assert.equal(month.totals.requests, 5)
    assert.equal(month.daily.length, 30)
  })

  it('lists users with their profile, saved and AI counts, never their password', async () => {
    const res = await admin.get('/api/admin/users').expect(200)
    const { items, total } = res.body.data
    assert.equal(total, 3)
    assert.deepEqual(
      items.map((user) => user.email),
      ['olive@example.com', 'member@example.com', 'admin@example.com'],
    )
    const memberRow = items.find((user) => user.email === 'member@example.com')
    assert.equal(memberRow.aiRequests, 3)
    assert.equal(memberRow.savedCount, 0)
    assert.ok(items.every((user) => !('passwordHash' in user) && user.id))

    const search = await admin.get('/api/admin/users').query({ q: 'OLIVE' }).expect(200)
    assert.deepEqual(
      search.body.data.items.map((user) => user.name),
      ['Olive Other'],
    )
    const admins = await admin.get('/api/admin/users').query({ role: 'admin' }).expect(200)
    assert.equal(admins.body.data.total, 1)
  })

  it('changes roles and access, records who did it, and never the admin themselves', async () => {
    await admin.patch(`/api/admin/users/${users.admin.id}`).send({ role: 'user' }).expect(400)
    await admin
      .patch('/api/admin/users/0123456789abcdef01234567')
      .send({ role: 'admin' })
      .expect(404)
    await admin.patch(`/api/admin/users/${users.other.id}`).send({}).expect(400)

    const promoted = await admin
      .patch(`/api/admin/users/${users.other.id}`)
      .send({ role: 'admin' })
      .expect(200)
    assert.equal(promoted.body.data.user.role, 'admin')

    const events = await models.AuditEvent.find().lean()
    assert.equal(events.length, 1)
    assert.equal(events[0].action, 'user.role_changed')
    assert.equal(String(events[0].actor), users.admin.id)
    assert.deepEqual(events[0].details, { from: 'user', to: 'admin' })
  })

  it('signs out and locks out a disabled account until it is enabled again', async () => {
    await member.get('/api/auth/me').expect(200)
    const res = await admin
      .patch(`/api/admin/users/${users.member.id}`)
      .send({ disabled: true })
      .expect(200)
    assert.ok(res.body.data.user.disabledAt)

    await member.get('/api/auth/me').expect(401)
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@example.com', password })
      .expect(403)
    assert.match(login.body.error.message, /disabled/)
    // A wrong password still gets the generic answer.
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@example.com', password: 'Wr0ngPassword' })
      .expect(401)

    const disabled = await admin.get('/api/admin/users').query({ status: 'disabled' }).expect(200)
    assert.deepEqual(
      disabled.body.data.items.map((user) => user.email),
      ['member@example.com'],
    )

    await admin.patch(`/api/admin/users/${users.member.id}`).send({ disabled: false }).expect(200)
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@example.com', password })
      .expect(200)

    const actions = (await models.AuditEvent.find().sort({ createdAt: 1 }).lean()).map(
      (event) => event.action,
    )
    assert.deepEqual(actions, ['user.role_changed', 'user.disabled', 'user.enabled'])
  })

  it('reports listing counts and embedding coverage', async () => {
    const res = await admin.get('/api/admin/data').expect(200)
    const { opportunities, sync } = res.body.data
    const contract = opportunities.types.find((row) => row.type === 'contract')
    assert.deepEqual([contract.open, contract.forecasted, contract.closed], [2, 0, 1])
    assert.equal(opportunities.total, 4)
    assert.equal(opportunities.active, 3)
    assert.equal(opportunities.pastDeadline, 1)
    assert.equal(opportunities.embedded, 2)
    assert.equal(opportunities.awaitingEmbedding, 1)
    assert.ok(sync.sources.length >= 2)
    assert.equal(sync.runs.length, 1)
  })

  it('records server errors and lists them with failed AI calls and syncs', async () => {
    const [{ requestLogger }, { errorHandler }] = await Promise.all([
      import('../src/middleware/requestLogger.js'),
      import('../src/middleware/errorHandler.js'),
    ])
    const failing = express()
    failing.use(requestLogger)
    failing.get('/api/broken', () => {
      throw new Error('Database exploded')
    })
    failing.use(errorHandler)

    const res = await request(failing).get('/api/broken?q=secret').expect(500)
    assert.equal(res.body.error.message, 'An unexpected error occurred')

    let stored = []
    for (let attempt = 0; attempt < 20 && !stored.length; attempt += 1) {
      await sleep(100)
      stored = await models.ErrorEvent.find().lean()
    }
    assert.equal(stored.length, 1)
    assert.equal(stored[0].path, '/api/broken')
    assert.equal(stored[0].message, 'Database exploded')
    assert.equal(stored[0].requestId, res.headers['x-request-id'])

    const errors = (await admin.get('/api/admin/errors').query({ days: 7 }).expect(200)).body.data
    assert.equal(errors.requests.length, 1)
    assert.equal(errors.requests[0].status, 500)
    assert.equal(errors.ai.length, 1)
    assert.equal(errors.ai[0].errorCode, 'AI_TIMEOUT')
    assert.equal(errors.ai[0].user.email, 'olive@example.com')
    assert.equal(errors.sync.length, 1)
    assert.equal(errors.sync[0].label, 'Grants.gov')
  })

  it('does not record a manual sync that cannot start', async () => {
    const before = await models.AuditEvent.countDocuments()
    await admin.post('/api/admin/sync/sam_gov').expect(400)
    assert.equal(await models.AuditEvent.countDocuments(), before)
  })
})
