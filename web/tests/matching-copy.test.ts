import { describe, expect, it } from 'vitest'
import { andList, atWeekend, matching, reasonLines, reasonSentence } from '@/copy/matching'
import { REASON_KINDS, type Reason, type ReasonKind } from '@/data/matching'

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
