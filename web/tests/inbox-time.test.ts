import { describe, expect, it } from 'vitest'
import { activityLabel } from '@/components/inbox/time'

// The Inbox's time column (#15): local time of the device, so the instants are built from local parts.
const NOW = new Date(2026, 10, 12, 15, 30) // Thursday 12 Nov 2026, 15:30

const at = (y: number, m: number, d: number, h = 10, min = 42) => new Date(y, m - 1, d, h, min).toISOString()

describe('activityLabel', () => {
  it('says the time for today', () => {
    expect(activityLabel(at(2026, 11, 12, 10, 42), NOW)).toBe('10:42')
    expect(activityLabel(at(2026, 11, 12, 0, 5), NOW)).toBe('00:05')
  })

  it('says Gestern for yesterday, however late it was', () => {
    expect(activityLabel(at(2026, 11, 11, 23, 59), NOW)).toBe('Gestern')
  })

  it('says the weekday within the last week', () => {
    expect(activityLabel(at(2026, 11, 10), NOW)).toBe('Di')
    expect(activityLabel(at(2026, 11, 9), NOW)).toBe('Mo')
    expect(activityLabel(at(2026, 11, 6), NOW)).toBe('Fr')
  })

  it('says the date from a week back, with the year when it is another one', () => {
    expect(activityLabel(at(2026, 11, 5), NOW)).toBe('05.11.')
    expect(activityLabel(at(2026, 3, 1), NOW)).toBe('01.03.')
    expect(activityLabel(at(2025, 12, 24), NOW)).toBe('24.12.25')
  })

  it('is empty for something that is no date', () => {
    expect(activityLabel('gestern abend', NOW)).toBe('')
  })
})
