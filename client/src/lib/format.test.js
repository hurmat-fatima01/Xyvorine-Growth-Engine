import { afterEach, describe, expect, it, vi } from 'vitest'
import { daysUntil, formatCount, formatDay, formatDuration, formatFileSize } from './format.js'

describe('formatCount', () => {
  it('keeps exact figures below ten thousand and compacts larger ones', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(9_999)).toBe('9,999')
    expect(formatCount(12_940)).toBe('12.9K')
    expect(formatCount(4_200_000)).toBe('4.2M')
  })

  it('shows a dash when there is no figure', () => {
    expect(formatCount(undefined)).toBe('—')
    expect(formatCount(null)).toBe('—')
  })
})

describe('formatDuration', () => {
  it('picks a unit that suits the size', () => {
    expect(formatDuration(850)).toBe('850 ms')
    expect(formatDuration(12_340)).toBe('12.3 s')
    expect(formatDuration(150_000)).toBe('3 min')
  })
})

describe('formatFileSize', () => {
  it('uses bytes, kilobytes and megabytes', () => {
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(20_480)).toBe('20 KB')
    expect(formatFileSize(3_355_443)).toBe('3.2 MB')
  })
})

describe('formatDay', () => {
  it('reads a calendar day as UTC so it never shifts by a day', () => {
    expect(formatDay('2026-12-01')).toBe('Dec 1')
  })
})

describe('daysUntil', () => {
  afterEach(() => vi.useRealTimers())

  it('counts calendar days to a deadline regardless of the time of day', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-10T23:30:00Z'))
    expect(daysUntil('2026-03-10T00:00:00Z')).toBe(0)
    expect(daysUntil('2026-03-11T00:00:00Z')).toBe(1)
    expect(daysUntil('2026-03-03T00:00:00Z')).toBe(-7)
    expect(daysUntil(null)).toBeNull()
  })
})
