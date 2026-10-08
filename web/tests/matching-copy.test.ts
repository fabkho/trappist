import { beforeAll, describe, expect, it } from 'vitest'
import { setOptionBook } from '@/copy/options'
import type { ProfileOption } from '@/data/options'
import { aboutHer, andList, andSentence, atWeekend, matching, reasonLines, reasonSentence, sentenceParts } from '@/copy/matching'
import { REASON_KINDS, coverFrom, type Reason, type ReasonKind } from '@/data/matching'

/** The Orga's lists as the options store lays them into the label book (a few of the seeded ones). */
const OPTIONS: ProfileOption[] = (
  [
    ['genre', 'romance', 'Romance'],
    ['genre', 'lyrik', 'Lyrik'],
    ['genre', 'young-adult', 'Young Adult'],
    ['hobby', 'wandern', 'Wandern'],
    ['drink', 'kaffee', 'Kaffee'],
    ['drink', 'tee', 'Tee'],
  ] as const
).map(([kind, key, label], i) => ({ id: `o${i}`, kind, key, label, position: i + 1, retired: false }))

beforeAll(() => setOptionBook(OPTIONS))

/** Every kind of reason the database sends, as she reads it. */
const EXAMPLES: Array<[Reason, string]> = [
  [{ kind: 'book', title: 'Altes Land', author: 'Dörte Hansen' }, 'Ihr liebt beide ‚Altes Land‘'],
  [{ kind: 'weekend', titles: ['Die Stille des Waldes'] }, 'Ihr wart beide bei der Stille des Waldes'],
  [
    { kind: 'weekend', titles: ['Die Stille des Waldes', 'Volumne 16'] },
    'Ihr wart beide bei der Stille des Waldes und bei Volumne 16',
  ],
  [{ kind: 'dislike', title: 'Fifty Shades' }, 'Ihr könnt beide nichts mit ‚Fifty Shades‘ anfangen'],
  [{ kind: 'sub', title: 'Krieg und Frieden' }, 'Bei euch beiden liegt ‚Krieg und Frieden‘ ungelesen'],
  [{ kind: 'city', city: 'Leipzig' }, 'Ihr wohnt beide in Leipzig'],
  [{ kind: 'author', name: 'Jane Austen' }, 'Ihr mögt beide Jane Austen'],
  [{ kind: 'near', km: 30 }, 'Ihr wohnt nur etwa 30 km auseinander'],
  [
    { kind: 'sub_love', title: 'Babel', loves: 'her' },
    '‚Babel‘ ist eins ihrer Lieblingsbücher und liegt auf deinem SuB',
  ],
  [{ kind: 'sub_love', title: 'Babel', loves: 'you' }, '‚Babel‘ liegt auf ihrem SuB, und du liebst es'],
  [{ kind: 'genre', keys: ['romance'], other: null }, 'Ihr lest beide gern Romance'],
  [
    { kind: 'genre', keys: ['lyrik', 'young-adult', 'andere'], other: 'Romantasy' },
    'Ihr lest beide gern Lyrik, Young Adult und Romantasy',
  ],
  [{ kind: 'screen', title: 'Gilmore Girls' }, 'Ihr schaut beide gern ‚Gilmore Girls‘'],
  [{ kind: 'hobby', keys: ['wandern', 'andere'], other: 'Podcasts' }, 'Ihr mögt beide Wandern und Podcasts'],
  [{ kind: 'language', language: 'en' }, 'Ihr lest beide am liebsten auf Englisch'],
  [{ kind: 'language', language: 'mixed' }, 'Ihr lest beide mal auf Deutsch, mal auf Englisch'],
  [{ kind: 'drink', keys: ['tee'], other: null }, 'Beim Lesen trinkt ihr beide am liebsten Tee'],
  [{ kind: 'drink', keys: ['kaffee', 'andere'], other: 'Chai' }, 'Beim Lesen trinkt ihr beide am liebsten Kaffee und Chai'],
  [{ kind: 'emoji', emojis: ['📚', '☕'] }, 'Ihr habt dieselben Lieblings-Emojis: 📚 ☕'],
  [{ kind: 'spark', title: 'Fourth Wing', loves: 'her' }, 'Sie liebt ‚Fourth Wing‘, du konntest nichts damit anfangen'],
  [{ kind: 'spark', title: 'Fourth Wing', loves: 'you' }, 'Du liebst ‚Fourth Wing‘, sie konnte nichts damit anfangen'],
]

describe('matching copy', () => {
  it.each(EXAMPLES)('says %j', (reason, sentence) => {
    expect(reasonSentence(reason)).toBe(sentence)
  })

  it('has a sentence for every kind', () => {
    const covered = new Set<ReasonKind>(EXAMPLES.map(([r]) => r.kind))
    expect([...covered].sort()).toEqual([...REASON_KINDS].sort())
  })

  it('never shows a number to rank by or the word „Match“', () => {
    const sentences = EXAMPLES.map(([r]) => reasonSentence(r))
    const labels = Object.values(matching).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)))
    for (const text of [...sentences, ...labels]) expect(text).not.toMatch(/match|%/i)
    // The tile lists them with ✦: no full stops.
    for (const text of sentences) expect(text).not.toMatch(/\.$/)
  })

  it('turns a weekend’s article dative', () => {
    expect(atWeekend('Die Stille des Waldes')).toBe('bei der Stille des Waldes')
    expect(atWeekend('Das Lesefest')).toBe('beim Lesefest')
    expect(atWeekend('Der Zauberwald')).toBe('beim Zauberwald')
    expect(atWeekend('Ein Austen-Herbst im Schwarzwald')).toBe('beim Austen-Herbst im Schwarzwald')
    expect(atWeekend('Eine Nacht am See')).toBe('bei der Nacht am See')
    expect(atWeekend('Volumne 16')).toBe('bei Volumne 16')
    expect(atWeekend('Diesseits')).toBe('bei Diesseits')
  })

  it('lists like German does', () => {
    expect(andList([])).toBe('')
    expect(andList(['A'])).toBe('A')
    expect(andList(['A', 'B'])).toBe('A und B')
    expect(andList(['A', 'B', 'C'])).toBe('A, B und C')
  })

  it('keeps Gesprächsstoff apart and the list short', () => {
    const reasons: Reason[] = [
      { kind: 'book', title: 'Altes Land', author: null },
      { kind: 'weekend', titles: ['Volumne 16'] },
      { kind: 'city', city: 'Leipzig' },
      { kind: 'spark', title: 'Fourth Wing', loves: 'you' },
    ]
    expect(reasonLines(reasons, 2)).toEqual({
      lines: ['Ihr liebt beide ‚Altes Land‘', 'Ihr wart beide bei Volumne 16'],
      spark: 'Du liebst ‚Fourth Wing‘, sie konnte nichts damit anfangen',
    })
    expect(reasonLines([])).toEqual({ lines: [], spark: null })
  })
})

describe('matching copy on Friends', () => {
  it('sets book titles apart, without their quotes', () => {
    expect(sentenceParts('Ihr liebt beide ‚Altes Land‘')).toEqual([
      { text: 'Ihr liebt beide ', title: false },
      { text: 'Altes Land', title: true },
    ])
    expect(sentenceParts('Bei euch beiden liegt ‚Babel‘ ungelesen')).toEqual([
      { text: 'Bei euch beiden liegt ', title: false },
      { text: 'Babel', title: true },
      { text: ' ungelesen', title: false },
    ])
    expect(sentenceParts('Ihr wohnt beide in Köln')).toEqual([{ text: 'Ihr wohnt beide in Köln', title: false }])
  })

  it('runs a second reason on from the first', () => {
    expect(andSentence({ kind: 'weekend', titles: ['Volumne 16'] })).toBe('und wart beide bei Volumne 16')
    expect(andSentence({ kind: 'sub', title: 'Babel' })).toBe('und bei euch beiden liegt ‚Babel‘ ungelesen')
    expect(andSentence({ kind: 'drink', keys: ['tee'], other: null })).toBe('und beim Lesen trinkt ihr beide am liebsten Tee')
    expect(andSentence({ kind: 'sub_love', title: 'Babel', loves: 'you' })).toBe('und ‚Babel‘ liegt auf ihrem SuB, und du liebst es')
  })

  it('words the strongest reason about her, for a suggestion', () => {
    expect(aboutHer([{ kind: 'book', title: 'Altes Land', author: null }])).toBe('liebt auch ‚Altes Land‘')
    expect(aboutHer([{ kind: 'weekend', titles: ['Die Stille des Waldes'] }])).toBe('war auch bei der Stille des Waldes')
    expect(aboutHer([{ kind: 'city', city: 'Köln' }])).toBe('wohnt auch in Köln')
    expect(aboutHer([])).toBeNull()
  })

  it('takes Gesprächsstoff only when there is nothing else', () => {
    const spark: Reason = { kind: 'spark', title: 'Fourth Wing', loves: 'her' }
    expect(aboutHer([spark, { kind: 'author', name: 'Jane Austen' }])).toBe('mag auch Jane Austen')
    expect(aboutHer([spark])).toBe('liebt ‚Fourth Wing‘, du eher nicht')
  })

  it('has a sentence about her for every kind, never with „Match“', () => {
    for (const [reason] of EXAMPLES) {
      const line = aboutHer([reason])!
      expect(line.length).toBeGreaterThan(0)
      expect(line).not.toMatch(/match/i)
    }
  })
})

describe('the cover of a shared book', () => {
  it('takes the first stored copy, however the title is spelt', () => {
    const hers = [{ title: 'Altes Land', cover: null }]
    const mine = [{ title: 'altes  land', cover: 'https://covers/altes-land.jpg' }]
    expect(coverFrom('Altes Land', hers, mine)).toBe('https://covers/altes-land.jpg')
    expect(coverFrom('Babel', hers, mine)).toBeNull()
  })
})
