import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

// A stand-in for the Python AI service that records what the API sends it.
const calls = []
let failNext = null

const aiServer = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null
    calls.push({ method: req.method, path: req.url, headers: req.headers, body })
    res.setHeader('Content-Type', 'application/json')

    if (failNext) {
      const { status, code } = failNext
      failNext = null
      res.statusCode = status
      return res.end(JSON.stringify({ error: { code, message: 'The AI provider is busy.' } }))
    }
    if (req.url.endsWith('/analysis')) {
      return res.end(
        JSON.stringify({
          data: {
            analysis: { summary: `Summary of ${body.opportunity.title}`, keyDates: [] },
            sources: [{ id: 1, documentName: 'Opportunity listing' }],
            index: { documents: [{ name: 'RFP.pdf', status: 'indexed', chunks: 12 }] },
            usage: [
              { model: 'gemini-embedding-001', inputTokens: 0, outputTokens: 0, calls: 1 },
              { model: 'gemini-3.8-flash', inputTokens: 1200, outputTokens: 300, calls: 1 },
            ],
          },
        }),
      )
    }
    if (req.url.endsWith('/chat')) {
      return res.end(
        JSON.stringify({
          data: {
            answer: `Answer to: ${body.question} [1]`,
            sources: [{ id: 1, documentName: 'Opportunity listing' }],
            usage: [{ model: 'gemini-3.8-flash', inputTokens: 500, outputTokens: 80, calls: 1 }],
          },
        }),
      )
    }
    res.statusCode = 404
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }))
  })
})

describe('opportunity AI', { skip: !hasDatabase && 'MONGODB_URI not configured' }, () => {
  let app
  let agent
  let opportunityId
  let AiUsage

  before(async () => {
    await new Promise((resolve) => aiServer.listen(0, '127.0.0.1', resolve))
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${aiServer.address().port}`

    await connectTestDatabase()
    const { Opportunity } = await import('../src/models/Opportunity.js')
    ;({ AiUsage } = await import('../src/models/AiUsage.js'))
    const opportunity = await Opportunity.create({
      source: 'grants_gov',
      sourceId: 'ai-1',
      type: 'grant',
      status: 'open',
      title: 'Rural broadband deployment grant',
      agency: 'Department of Agriculture',
      description: 'Funds broadband infrastructure in rural areas.',
      closeDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      documents: [
        { name: 'N/A', url: 'N/A' },
        { name: 'NOFO.pdf', url: 'https://apply07.grants.gov/att/1' },
      ],
      sourceUrl: 'https://www.grants.gov/search-results-detail/1',
      lastSeenAt: new Date(),
      detailsFetchedAt: new Date(),
    })
    opportunityId = opportunity.id

    const { createApp } = await import('../src/app.js')
    app = createApp()
    agent = request.agent(app)
    await agent
      .post('/api/auth/register')
      .send({ name: 'Owner', email: 'owner@example.com', password: 'Str0ngPassword' })
    await agent.put('/api/profile').send({
      businessName: 'Prairie Fiber LLC',
      industry: 'Telecommunications',
      certifications: ['HUBZone'],
    })
  })

  after(async () => {
    await disconnectTestDatabase()
    await new Promise((resolve) => aiServer.close(resolve))
  })

  const analysisUrl = () => `/api/opportunities/${opportunityId}/analysis`
  const messagesUrl = () => `/api/opportunities/${opportunityId}/conversation/messages`

  it('requires authentication', async () => {
    await request(app).get(analysisUrl()).expect(401)
    await request(app).post(messagesUrl()).send({ content: 'Hi' }).expect(401)
  })

  it('has no analysis until one is generated', async () => {
    const res = await agent.get(analysisUrl()).expect(200)
    assert.equal(res.body.data.analysis, null)
  })

  it('generates an analysis once and serves it from storage afterwards', async () => {
    const first = await agent.post(analysisUrl()).send({}).expect(200)
    const { analysis } = first.body.data
    assert.equal(analysis.analysis.summary, 'Summary of Rural broadband deployment grant')
    assert.equal(analysis.model, 'gemini-3.8-flash')
    assert.equal(analysis.documents[0].name, 'RFP.pdf')
    assert.equal(analysis.generatedBy, undefined)

    const sent = calls.at(-1)
    assert.equal(sent.path, `/v1/opportunities/${opportunityId}/analysis`)
    assert.ok(sent.headers['x-internal-key'])
    assert.ok(sent.headers['x-request-id'])
    // Placeholder links are not sent for download, and internal fields stay private.
    assert.deepEqual(
      sent.body.opportunity.documents.map((doc) => doc.url),
      ['https://apply07.grants.gov/att/1'],
    )
    assert.equal('descriptionUrl' in sent.body.opportunity, false)

    const callsBefore = calls.length
    const cached = await agent.post(analysisUrl()).send({}).expect(200)
    assert.equal(cached.body.data.analysis.id, analysis.id)
    assert.equal(calls.length, callsBefore)

    await agent.post(analysisUrl()).send({ refresh: true }).expect(200)
    assert.equal(calls.length, callsBefore + 1)

    const fetched = await agent.get(analysisUrl()).expect(200)
    assert.equal(fetched.body.data.analysis.id, analysis.id)
  })

  it('records token usage for each AI call', async () => {
    const usage = await AiUsage.find({ operation: 'analysis' }).lean()
    assert.equal(usage.length, 2)
    assert.equal(usage[0].status, 'succeeded')
    assert.equal(usage[0].inputTokens, 1200)
    assert.equal(usage[0].outputTokens, 300)
    assert.equal(usage[0].models.length, 2)
  })

  it('answers questions with conversation history and the business profile', async () => {
    const first = await agent.post(messagesUrl()).send({ content: 'What is funded?' }).expect(201)
    assert.deepEqual(
      first.body.data.messages.map((m) => [m.role, m.content]),
      [
        ['user', 'What is funded?'],
        ['assistant', 'Answer to: What is funded? [1]'],
      ],
    )
    assert.equal(first.body.data.messages[1].sources[0].documentName, 'Opportunity listing')
    assert.deepEqual(calls.at(-1).body.history, [])
    assert.equal(calls.at(-1).body.profile.businessName, 'Prairie Fiber LLC')

    await agent.post(messagesUrl()).send({ content: 'And the deadline?' }).expect(201)
    assert.deepEqual(
      calls.at(-1).body.history.map((m) => m.role),
      ['user', 'assistant'],
    )

    const conversation = await agent
      .get(`/api/opportunities/${opportunityId}/conversation`)
      .expect(200)
    assert.equal(conversation.body.data.messages.length, 4)
  })

  it('keeps conversations private to each user', async () => {
    const other = request.agent(app)
    await other
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'other@example.com', password: 'Str0ngPassword' })
    const res = await other.get(`/api/opportunities/${opportunityId}/conversation`).expect(200)
    assert.deepEqual(res.body.data.messages, [])
  })

  it('passes AI rate limits through and records the failure', async () => {
    failNext = { status: 429, code: 'AI_RATE_LIMITED' }
    const res = await agent.post(messagesUrl()).send({ content: 'Who can apply?' }).expect(429)
    assert.equal(res.body.error.code, 'AI_RATE_LIMITED')

    const failed = await AiUsage.findOne({ status: 'failed' }).lean()
    assert.equal(failed.operation, 'chat')
    assert.equal(failed.errorCode, 'AI_RATE_LIMITED')

    const conversation = await agent.get(`/api/opportunities/${opportunityId}/conversation`)
    assert.equal(conversation.body.data.messages.length, 4)
  })

  it('validates questions and opportunity ids', async () => {
    const empty = await agent.post(messagesUrl()).send({ content: '   ' }).expect(400)
    assert.equal(empty.body.error.details[0].path, 'content')
    await agent.get('/api/opportunities/not-an-id/analysis').expect(400)
    await agent
      .post(`/api/opportunities/${'a'.repeat(24)}/analysis`)
      .send({})
      .expect(404)
  })

  it('clears a conversation', async () => {
    await agent.delete(`/api/opportunities/${opportunityId}/conversation`).expect(204)
    const res = await agent.get(`/api/opportunities/${opportunityId}/conversation`)
    assert.deepEqual(res.body.data.messages, [])
  })
})
