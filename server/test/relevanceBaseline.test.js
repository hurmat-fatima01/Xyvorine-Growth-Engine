import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { connectTestDatabase, disconnectTestDatabase, hasDatabase } from './helpers/db.js'

const DIMENSIONS = 8
const randomVector = () => Array.from({ length: DIMENSIONS }, () => Math.random() - 0.5)

describe('relevance baseline', { skip: !hasDatabase && 'no database' }, () => {
  let Opportunity
  let RelevanceBaseline

  before(async () => {
    await connectTestDatabase()
    ;({ Opportunity } = await import('../src/models/Opportunity.js'))
    ;({ RelevanceBaseline } = await import('../src/models/RelevanceBaseline.js'))
    await Opportunity.insertMany(
      ['contract', 'grant'].flatMap((type) =>
        Array.from({ length: 60 }, (_, i) => ({
          source: 'sam_gov',
          sourceId: `${type}-${i}`,
          type,
          status: 'open',
          title: `${type} ${i}`,
          lastSeenAt: new Date(),
          embedding: randomVector(),
          embeddedAt: new Date(),
        })),
      ),
    )
  })

  after(disconnectTestDatabase)

  it('stores sampled embeddings compactly, one document per type', async () => {
    const { refreshRelevanceBaseline } = await import('../src/services/embedding.service.js')
    const samples = await refreshRelevanceBaseline()
    assert.equal(samples.contract.length, 60)
    assert.equal(samples.grant.length, 60)

    const stored = await RelevanceBaseline.find().lean()
    assert.equal(stored.length, 2)
    for (const doc of stored) {
      assert.equal(doc.count, 60)
      assert.equal(doc.dimensions, DIMENSIONS)
      assert.equal(doc.vectors.buffer.byteLength, 60 * DIMENSIONS * 4)
    }
  })

  it('restores the stored samples after a restart instead of sampling again', async () => {
    // Without listing embeddings, a fresh sample would be empty and give no scale.
    await Opportunity.updateMany({}, { $unset: { embedding: '', embeddedAt: '' } })
    const restarted = await import('../src/services/embedding.service.js?restart')

    const vector = randomVector()
    const scale = await restarted.relevanceScale(vector)
    assert.ok(scale, 'expected a relevance scale from the stored baseline')
    const relevance = scale(0.9, 'contract')
    assert.equal(typeof relevance, 'number')
    assert.ok(Number.isFinite(relevance))
    assert.equal(scale(0.9, 'unknown'), null)

    // A vector of another size (a different embedding model) cannot use these samples.
    assert.equal(await restarted.relevanceScale([...vector, 0.1]), null)
  })
})
