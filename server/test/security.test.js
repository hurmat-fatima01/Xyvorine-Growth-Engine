import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

describe('security', { skip: !hasDatabase && 'no database' }, () => {
  let app
  let agent
  let user

  before(async () => {
    await connectTestDatabase()
    const { createApp } = await import('../src/app.js')
    app = createApp()
    agent = request.agent(app)
    const res = await agent
      .post('/api/auth/register')
      .send({ name: 'Sam Secure', email: 'secure@example.com', password: 'Str0ngPassword' })
      .expect(201)
    user = res.body.data.user
  })

  after(disconnectTestDatabase)

  it('issues the session cookie as HttpOnly, SameSite and site-wide', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'secure@example.com', password: 'Str0ngPassword' })
      .expect(200)
    const cookie = res.headers['set-cookie'].find((value) => value.startsWith('xy_session='))
    assert.match(cookie, /HttpOnly/i)
    assert.match(cookie, /SameSite=Lax/i)
    assert.match(cookie, /Path=\//)
  })

  it('rejects query operators in place of credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $ne: null } })
      .expect(400)
    assert.equal(res.body.error.code, 'BAD_REQUEST')
  })

  it('ignores fields a user may not set, such as their role', async () => {
    await agent.patch('/api/account').send({ name: 'Sam S', role: 'admin' }).expect(200)
    const me = await agent.get('/api/auth/me').expect(200)
    assert.equal(me.body.data.user.role, 'user')
    await agent.get('/api/admin/overview').expect(403)
  })

  it('keeps a profile tied to its owner whatever the request body says', async () => {
    const res = await agent
      .put('/api/profile')
      .send({ businessName: 'Secure Co', industry: 'Consulting', user: '0123456789abcdef01234567' })
      .expect(200)
    assert.equal(res.body.data.profile.user, user.id)
  })

  it('does not allow other origins to read responses', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://attacker.example')
      .expect(200)
    // Browsers compare this with the page's origin, so another site cannot read the response.
    assert.notEqual(res.headers['access-control-allow-origin'], 'https://attacker.example')

    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5180')
    assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5180')
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true')
  })

  it('refuses oversized request bodies', async () => {
    const res = await agent
      .put('/api/profile')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ businessName: 'x'.repeat(1_100_000) }))
      .expect(413)
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE')
  })
})
