import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import request from 'supertest'

let app

before(async () => {
  const { createApp } = await import('../src/app.js')
  app = createApp()
})

describe('health endpoints', () => {
  it('GET /api/health reports liveness', async () => {
    const res = await request(app).get('/api/health').expect(200)
    assert.equal(res.body.data.status, 'ok')
    assert.equal(typeof res.body.data.uptime, 'number')
  })

  it('GET /api/health/ready reports degraded when dependencies are down', async () => {
    const res = await request(app).get('/api/health/ready').expect(503)
    assert.deepEqual(res.body.data.checks, { database: 'down', aiService: 'down' })
  })
})

describe('request handling', () => {
  it('returns a request id header', async () => {
    const res = await request(app).get('/api/health')
    assert.match(res.headers['x-request-id'], /^[\w-]{8,64}$/)
  })

  it('echoes a valid incoming request id', async () => {
    const res = await request(app).get('/api/health').set('X-Request-Id', 'client-abc-12345')
    assert.equal(res.headers['x-request-id'], 'client-abc-12345')
  })

  it('returns a structured 404 for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist').expect(404)
    assert.equal(res.body.error.code, 'NOT_FOUND')
    assert.ok(res.body.error.requestId)
  })

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400)
    assert.equal(res.body.error.code, 'BAD_REQUEST')
  })

  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/api/health')
    assert.equal(res.headers['x-powered-by'], undefined)
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
  })
})
