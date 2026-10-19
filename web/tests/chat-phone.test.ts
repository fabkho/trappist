import { describe, expect, it } from 'vitest'
import { formatPhone } from '../app/components/chat/phone'

// The shared number's spelling (docs/parity.md, Chat). The thread's day separators, times and runs
// moved to the UI base with their tests.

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
