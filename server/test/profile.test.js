import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

const validProfile = {
  businessName: 'Northwind Security LLC',
  industry: 'Cybersecurity',
  description: 'Managed security services for public sector organizations.',
  productsAndServices: ['Penetration testing', 'SOC monitoring', 'Penetration testing'],
  location: { city: 'Austin', state: 'TX', country: 'United States', postalCode: '78701' },
  size: '11-50',
  certifications: ['Small Business', 'WOSB'],
  areasOfInterest: ['Federal contracts'],
  capabilities: ['24/7 incident response'],
  naicsCodes: ['541512', '541519'],
}

describe('business profile', { skip: !hasDatabase && 'MONGODB_URI not configured' }, () => {
  let app
  let owner
  let other

  before(async () => {
    await connectTestDatabase()
    const { createApp } = await import('../src/app.js')
    app = createApp()

    owner = request.agent(app)
    other = request.agent(app)
    await owner
      .post('/api/auth/register')
      .send({ name: 'Owner', email: 'profile-owner@example.com', password: 'Str0ngPassword' })
    await other
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'profile-other@example.com', password: 'Str0ngPassword' })
  })

  after(disconnectTestDatabase)

  it('requires authentication', async () => {
    await request(app).get('/api/profile').expect(401)
    await request(app).put('/api/profile').send(validProfile).expect(401)
  })

  it('returns null before a profile is created', async () => {
    const res = await owner.get('/api/profile').expect(200)
    assert.equal(res.body.data.profile, null)
  })

  it('creates a profile and removes duplicate list entries', async () => {
    const res = await owner.put('/api/profile').send(validProfile).expect(200)
    const { profile } = res.body.data
    assert.equal(profile.businessName, 'Northwind Security LLC')
    assert.deepEqual(profile.productsAndServices, ['Penetration testing', 'SOC monitoring'])
    assert.ok(profile.id)
    assert.equal(profile._id, undefined)
  })

  it('updates the existing profile instead of creating another', async () => {
    await owner.put('/api/profile').send({ ...validProfile, industry: 'Information security' })
    const res = await owner.get('/api/profile').expect(200)
    assert.equal(res.body.data.profile.industry, 'Information security')

    const { BusinessProfile } = await import('../src/models/BusinessProfile.js')
    assert.equal(await BusinessProfile.countDocuments(), 1)
  })

  it('keeps profiles private to their owner', async () => {
    const res = await other.get('/api/profile').expect(200)
    assert.equal(res.body.data.profile, null)
  })

  it('validates required fields, sizes and NAICS codes', async () => {
    const res = await owner
      .put('/api/profile')
      .send({ ...validProfile, businessName: '', size: 'huge', naicsCodes: ['abc'] })
      .expect(400)
    const paths = res.body.error.details.map((d) => d.path)
    assert.ok(paths.includes('businessName'))
    assert.ok(paths.includes('size'))
    assert.ok(paths.some((p) => p.startsWith('naicsCodes')))
  })
})
