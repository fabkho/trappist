import { beforeAll, describe, expect, it } from 'vitest'
import { setOptionBook } from '@/copy/options'
import type { ProfileOption } from '@/data/options'
import { aboutHer, andList, andSentence, matching, reasonLines, reasonSentence, sentenceParts } from '@/copy/matching'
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
  [{ kind: 'weekend', names: ['Volume 3'], volumes: [3] }, 'Ihr wart beide bei Volume 3'],
  [{ kind: 'weekend', names: ['Volume 1', 'Weekend London'], volumes: [1, null] },
    'Ihr wart beide bei Volume 1 und Weekend London'],
  [{ kind: 'dislike', title: 'Fifty Shades' }, 'Ihr könnt beide nichts mit ‚Fifty Shades‘ anfangen'],
  [{ kind: 'sub', title: 'Krieg und Frieden' }, 'Bei euch beiden liegt ‚Krieg und Frieden‘ ungelesen'],
  [{ kind: 'city', city: 'Leipzig' }, 'Ihr wohnt beide in Leipzig'],
  [{ kind: 'autobuy', name: 'Rebecca Yarros' }, 'Von Rebecca Yarros kauft ihr beide jedes Buch ungesehen'],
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
  // No maximum on genres: a long list of shared ones says three and „und mehr“.
  [
    { kind: 'genre', keys: ['lyrik', 'young-adult', 'romance', 'klassiker', 'sachbuch'], other: null },
    'Ihr lest beide gern Lyrik, Young Adult, Romance und mehr',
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

  it('keeps Gesprächsstoff apart and the list short', () => {
    const reasons: Reason[] = [
      { kind: 'book', title: 'Altes Land', author: null },
      { kind: 'weekend', names: ['Volume 5'], volumes: [5] },
      { kind: 'city', city: 'Leipzig' },
      { kind: 'spark', title: 'Fourth Wing', loves: 'you' },
    ]
    expect(reasonLines(reasons, 2)).toEqual({
      lines: ['Ihr liebt beide ‚Altes Land‘', 'Ihr wart beide bei Volume 5'],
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
    expect(andSentence({ kind: 'weekend', names: ['Volume 5'], volumes: [5] })).toBe('und wart beide bei Volume 5')
    expect(andSentence({ kind: 'autobuy', name: 'Rebecca Yarros' })).toBe('und von Rebecca Yarros kauft ihr beide jedes Buch ungesehen')
    expect(andSentence({ kind: 'sub', title: 'Babel' })).toBe('und bei euch beiden liegt ‚Babel‘ ungelesen')
    expect(andSentence({ kind: 'drink', keys: ['tee'], other: null })).toBe('und beim Lesen trinkt ihr beide am liebsten Tee')
    expect(andSentence({ kind: 'sub_love', title: 'Babel', loves: 'you' })).toBe('und ‚Babel‘ liegt auf ihrem SuB, und du liebst es')
  })

  it('words the strongest reason about her, for a suggestion', () => {
    expect(aboutHer([{ kind: 'book', title: 'Altes Land', author: null }])).toBe('liebt auch ‚Altes Land‘')
    expect(aboutHer([{ kind: 'autobuy', name: 'Rebecca Yarros' }])).toBe('kauft auch jedes Buch von Rebecca Yarros')
    expect(aboutHer([{ kind: 'weekend', names: ['Volume 7'], volumes: [7] }])).toBe('war auch bei Volume 7')
    expect(aboutHer([{ kind: 'weekend', names: ['Weekend London'], volumes: [null] }])).toBe('war auch bei Weekend London')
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
