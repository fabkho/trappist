import { describe, expect, it } from 'vitest'
import {
  clockTime,
  compareCreated,
  dayKey,
  dayLabel,
  daysAgo,
  formatPhone,
  timeline,
} from '../app/components/chat/timeline'

// The chat's pure rules (docs/parity.md, Chat): day separators, times and the
// shared number's spelling. Dates are built in the local time zone, as the
// helpers read them, so the suite holds wherever it runs.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min)
const iso = (date: Date) => date.toISOString()

describe('dayLabel', () => {
  const now = at(2026, 3, 11, 9, 30) // a Wednesday

  it('says Heute and Gestern by calendar day, not by 24 hours', () => {
    expect(dayLabel(at(2026, 3, 11, 0, 1), now)).toBe('Heute')
    expect(dayLabel(at(2026, 3, 10, 23, 59), now)).toBe('Gestern')
    expect(dayLabel(at(2026, 3, 10, 0, 0), now)).toBe('Gestern')
  })

  it('names the weekday within the last week', () => {
    expect(dayLabel(at(2026, 3, 9), now)).toBe('Montag')
    expect(dayLabel(at(2026, 3, 5), now)).toBe('Donnerstag')
  })

  it('writes the date from a week back, with the year once it is not this one', () => {
    expect(dayLabel(at(2026, 3, 4), now)).toBe('4. März')
    expect(dayLabel(at(2026, 1, 1), now)).toBe('1. Januar')
    expect(dayLabel(at(2025, 12, 24), now)).toBe('24. Dezember 2025')
  })

  it('reads a day ahead of the clock as its date', () => {
    expect(dayLabel(at(2026, 3, 12), now)).toBe('12. März')
  })

  it('counts calendar days across a clock change', () => {
    // Summer time starts on 29 March 2026 in Germany: that day has 23 hours.
    expect(daysAgo(at(2026, 3, 28, 12), at(2026, 3, 30, 12))).toBe(2)
    expect(daysAgo(at(2026, 10, 24, 23, 30), at(2026, 10, 25, 0, 30))).toBe(1)
  })
})

describe('clockTime', () => {
  it('is 24 hours, the hour without a leading zero', () => {
    expect(clockTime(at(2026, 3, 11, 9, 5))).toBe('9:05')
    expect(clockTime(at(2026, 3, 11, 14, 30))).toBe('14:30')
    expect(clockTime(at(2026, 3, 11, 0, 0))).toBe('0:00')
  })
})

describe('timeline', () => {
  const now = at(2026, 3, 11, 18)
  const message = (key: string, date: Date) => ({ key, createdAt: iso(date) })

  it('puts a separator before the first message of each day', () => {
    const rows = timeline(
      [
        message('a', at(2026, 3, 9, 20)),
        message('b', at(2026, 3, 10, 8)),
        message('c', at(2026, 3, 10, 9)),
        message('d', at(2026, 3, 11, 7)),
      ],
      now,
      (m) => m.key,
    )
    expect(rows.map((r) => (r.type === 'day' ? `[${r.label}]` : r.key))).toEqual([
      '[Montag]',
      'a',
      '[Gestern]',
      'b',
      'c',
      '[Heute]',
      'd',
    ])
  })

  it('keys separators by day, so they keep their element while the thread grows', () => {
    const rows = timeline([message('a', at(2026, 3, 11, 7))], now, (m) => m.key)
    expect(rows[0]).toEqual({ type: 'day', key: `day-${dayKey(at(2026, 3, 11))}`, label: 'Heute' })
  })

  it('is empty without messages', () => {
    expect(timeline([], now, () => 'x')).toEqual([])
  })
})

describe('compareCreated', () => {
  it('orders by time, and by the microseconds a Date drops', () => {
    const a = { createdAt: '2026-03-11T10:00:00.123401+00:00' }
    const b = { createdAt: '2026-03-11T10:00:00.123402+00:00' }
    const c = { createdAt: '2026-03-11T11:00:00+01:00' } // the same instant as 10:00 UTC
    expect(compareCreated(a, b)).toBeLessThan(0)
    expect(compareCreated(b, a)).toBeGreaterThan(0)
    expect(compareCreated(a, a)).toBe(0)
    expect(compareCreated({ createdAt: '2026-03-11T09:59:59Z' }, c)).toBeLessThan(0)
  })
})

describe('formatPhone', () => {
  it('spaces a German mobile number the way it is read out', () => {
    expect(formatPhone('+4915123456789')).toBe('+49 151 2345 6789')
    expect(formatPhone('+491701234567')).toBe('+49 170 1234 567')
  })

  it('does not guess area codes: just the country code apart', () => {
    expect(formatPhone('+49301234567')).toBe('+49 301234567')
    expect(formatPhone('+436641234567')).toBe('+43 6641234567')
  })

  it('keeps any other number as stored', () => {
    expect(formatPhone('+12025550123')).toBe('+12025550123')
    expect(formatPhone('015123456789')).toBe('015123456789')
  })
})
