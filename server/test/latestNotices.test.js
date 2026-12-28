import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { latestNotices } from '../src/services/opportunity.service.js'

const entry = (id, rank, item) => ({ rank, item: { id, source: 'sam_gov', ...item } })

describe('latestNotices', () => {
  it('keeps the latest notice of a solicitation at its best rank', () => {
    const result = latestNotices([
      entry('presol', 3, { number: 'W912-1', postedDate: '2026-11-01' }),
      entry('other', 2, { number: 'N61-7', postedDate: '2026-12-01' }),
      entry('sol', 1, { number: 'W912-1', postedDate: '2026-12-10' }),
    ])
    assert.deepEqual(
      result.map((e) => [e.item.id, e.rank]),
      [
        ['sol', 3],
        ['other', 2],
      ],
    )
  })

  it('leaves listings without a number and different sources apart', () => {
    const result = latestNotices([
      entry('a', 2, { number: null }),
      entry('b', 1, { number: null }),
      entry('c', 1, { number: 'X-1' }),
      { rank: 0, item: { id: 'd', source: 'grants_gov', number: 'X-1' } },
    ])
    assert.deepEqual(
      result.map((e) => e.item.id),
      ['a', 'b', 'c', 'd'],
    )
  })
})
