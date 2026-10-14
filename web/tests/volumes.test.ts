import { describe, expect, it } from 'vitest'

import { byWeekend, volumeLabel, weekendCodeBase, weekendLabel, weekendsLine, weekendWhen } from '../app/copy/volumes'

/**
 * How a weekend reads (owner's round r10): its own title when it has one, else „Volume N“. One helper
 * for every screen, so a profile, the map's chips, the Orga's lists and the invite code agree — and the
 * database keeps the same rule (`public.weekend_name()`, `public.weekend_code_base()`).
 */
describe('how a weekend reads', () => {
  it('says „Volume N“ for a numbered one', () => {
    expect(weekendLabel({ title: 'Volume 3', volume: 3 })).toBe('Volume 3')
    expect(weekendLabel({ title: null, volume: 3 })).toBe('Volume 3')
    expect(volumeLabel(3)).toBe('Volume 3')
  })

  it('says the title for a weekend that has one of its own', () => {
    expect(weekendLabel({ title: 'Weekend London', volume: null })).toBe('Weekend London')
    // A blank title is no title (the database stores none), so the number leads.
    expect(weekendLabel({ title: '   ', volume: 7 })).toBe('Volume 7')
  })

  it('lists them: the Volumes ascending, then the titled ones newest first', () => {
    const weekends = [
      { title: 'Weekend London', volume: null, startsOn: '2026-10-01' },
      { title: 'Volume 3', volume: 3, startsOn: '2025-11-01' },
      { title: 'Sommer am See', volume: null, startsOn: '2026-06-01' },
      { title: 'Volume 1', volume: 1, startsOn: '2025-05-01' },
    ]
    expect([...weekends].sort(byWeekend).map(weekendLabel)).toEqual([
      'Volume 1',
      'Volume 3',
      'Weekend London',
      'Sommer am See',
    ])
    expect(weekendsLine(weekends)).toBe('Volume 1 · Volume 3 · Weekend London · Sommer am See')
  })

  it('gives a weekend in a list the month and year it was in', () => {
    expect(weekendWhen({ title: 'Volume 3', volume: 3, startsOn: '2025-11-12' })).toBe('Volume 3 · Nov. 2025')
    expect(weekendWhen({ title: 'Weekend London', volume: null, startsOn: '2026-10-02' })).toBe(
      'Weekend London · Okt. 2026',
    )
  })
})

/**
 * The code the Orga's form suggests (`public.weekend_code_base()`): VOLUME<n> for a Volume, and for a
 * weekend with a title of its own that title read as a code.
 */
describe('the suggested invite code', () => {
  it('is VOLUME<n> for a Volume', () => {
    expect(weekendCodeBase({ title: 'Volume 3', volume: 3 })).toBe('VOLUME3')
  })

  it('is the title for a weekend with one of its own: upper-cased, blanks and punctuation gone', () => {
    expect(weekendCodeBase({ title: 'Weekend London', volume: null })).toBe('WEEKENDLONDON')
  })

  it('transliterates umlauts (ä → AE) and ß → SS', () => {
    expect(weekendCodeBase({ title: 'Wälder & Seen', volume: null })).toBe('WAELDERSEEN')
    expect(weekendCodeBase({ title: 'grüße', volume: null })).toBe('GRUESSE')
    expect(weekendCodeBase({ title: 'WÄLDER', volume: null })).toBe('WAELDER')
  })

  it('cuts at 27 characters, so the „-2“ of a taken code still fits', () => {
    expect(weekendCodeBase({ title: 'Sommer'.repeat(8), volume: null })).toHaveLength(27)
  })

  it('falls back to WEEKEND when too little is left to read as a code', () => {
    // A code is 4–32 characters of A–Z, 0–9 and "-" (`admin_invite_code_invalid`), so fewer than four
    // left is no code at all.
    expect(weekendCodeBase({ title: 'Rom', volume: null })).toBe('WEEKEND')
    expect(weekendCodeBase({ title: 'Es', volume: null })).toBe('WEEKEND')
    expect(weekendCodeBase({ title: '…', volume: null })).toBe('WEEKEND')
    expect(weekendCodeBase({ title: null, volume: null })).toBe('WEEKEND')
    // Four characters are a code.
    expect(weekendCodeBase({ title: 'Bonn', volume: null })).toBe('BONN')
  })
})
