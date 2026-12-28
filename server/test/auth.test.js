import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

const PASSWORD = 'Str0ngPassword'

describe('auth and account', { skip: !hasDatabase && 'MONGODB_URI not configured' }, () => {
  let app

  before(async () => {
    await connectTestDatabase()
    const { createApp } = await import('../src/app.js')
    app = createApp()
  })

  after(disconnectTestDatabase)

  const register = (agent, overrides = {}) =>
    agent.post('/api/auth/register').send({
      name: 'Test Owner',
      email: 'owner@example.com',
      password: PASSWORD,
      ...overrides,
    })

  it('registers a user, sets an httpOnly session cookie and hides the password hash', async () => {
    const res = await register(request(app)).expect(201)
    assert.equal(res.body.data.user.email, 'owner@example.com')
    assert.equal(res.body.data.user.role, 'user')
    assert.equal(res.body.data.user.passwordHash, undefined)
    const cookie = res.headers['set-cookie'].join(';')
    assert.match(cookie, /xy_session=/)
    assert.match(cookie, /HttpOnly/i)
  })

  it('rejects a duplicate email regardless of case', async () => {
    const res = await register(request(app), { email: 'OWNER@example.com' }).expect(409)
    assert.equal(res.body.error.code, 'CONFLICT')
  })

  it('rejects weak passwords with field details', async () => {
    const res = await register(request(app), {
      email: 'weak@example.com',
      password: 'short',
    }).expect(400)
    assert.ok(res.body.error.details.some((d) => d.path === 'password'))
  })

  it('rejects invalid credentials with a generic message', async () => {
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD })
      .expect(401)
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@example.com', password: 'WrongPass1' })
      .expect(401)
    assert.equal(unknown.body.error.message, wrong.body.error.message)
  })

  it('logs in, returns the current user and logs out', async () => {
    const agent = request.agent(app)
    await agent
      .post('/api/auth/login')
      .send({ email: 'owner@example.com', password: PASSWORD })
      .expect(200)

    const me = await agent.get('/api/auth/me').expect(200)
    assert.equal(me.body.data.user.email, 'owner@example.com')

    await agent.post('/api/auth/logout').expect(204)
    await agent.get('/api/auth/me').expect(401)
  })

  it('rejects requests without a session or with a tampered token', async () => {
    await request(app).get('/api/auth/me').expect(401)
    await request(app).get('/api/auth/me').set('Cookie', 'xy_session=not.a.token').expect(401)
  })

  it('updates the account name', async () => {
    const agent = request.agent(app)
    await agent.post('/api/auth/login').send({ email: 'owner@example.com', password: PASSWORD })
    const res = await agent.patch('/api/account').send({ name: 'Renamed Owner' }).expect(200)
    assert.equal(res.body.data.user.name, 'Renamed Owner')
  })

  it('changes the password and invalidates other sessions', async () => {
    const current = request.agent(app)
    const other = request.agent(app)
    await current.post('/api/auth/login').send({ email: 'owner@example.com', password: PASSWORD })
    await other.post('/api/auth/login').send({ email: 'owner@example.com', password: PASSWORD })

    // Token iat has one-second resolution, so ensure the change lands in a later second.
    await new Promise((resolve) => setTimeout(resolve, 2100))

    await current
      .put('/api/account/password')
      .send({ currentPassword: 'WrongPass1', newPassword: 'N3wPassword' })
      .expect(400)
    await current
      .put('/api/account/password')
      .send({ currentPassword: PASSWORD, newPassword: 'N3wPassword' })
      .expect(204)

    await current.get('/api/auth/me').expect(200)
    await other.get('/api/auth/me').expect(401)
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@example.com', password: 'N3wPassword' })
      .expect(200)
  })
})
