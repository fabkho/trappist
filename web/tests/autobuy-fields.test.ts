import { describe, expect, it } from 'vitest'
import { checkAuthors, checkMore } from '@/data/checks'
import { authorInputs, formValues, moreInput, moreShown, type Draft, type MoreValues } from '@/data/draft'
import {
  authorNameKey,
  AUTOBUY_MAX,
  AUTOBUY_NAME_MAX,
  AUTOBUY_TOP_WORK_MAX,
  hasMore,
  moreFromRow,
  NO_MORE,
  retypedAuthor,
  type AutobuyAuthor,
} from '@/data/more'

/**
 * Auto-Buy-Autor:innen without the stack (app/data/more.ts, draft.ts, checks.ts): the name as the database
 * compares it, the form's checks and the write the form becomes. The database holds the same rules
 * (profile_fields_autobuy_authors_test.sql); the round trip against it is in profile.test.ts.
 */

const form = (more: Partial<MoreValues> = {}): MoreValues => ({
  screens: [],
  subBooks: [],
  readingLanguage: null,
  drinks: [],
  drinkOther: '',
  emojis: '',
  hobbies: [],
  hobbyOther: '',
  readingFormats: [],
  pets: [],
  subRange: null,
  subCount: '',
  autobuyAuthors: [],
  instagram: '',
  goodreads: '',
  reado: '',
  storygraph: '',
  tiktok: '',
  fable: '',
  bookie: '',
  ...more,
})

const picked: AutobuyAuthor = { name: 'Rebecca Yarros', olKey: 'OL7825177A', topWork: 'Iron Flame' }
const typed: AutobuyAuthor = { name: 'Lotta Petersen', olKey: null, topWork: null }

describe('an author name as a key (matching_author_key)', () => {
  it('folds case, accents, ß, punctuation and the order of the words', () => {
    expect(authorNameKey('Hoover, Colleen')).toBe(authorNameKey('Colleen Hoover'))
    expect(authorNameKey('Heinz Strauß')).toBe(authorNameKey('strauss heinz'))
    expect(authorNameKey('Gabriel García Márquez')).toBe(authorNameKey('Marquez, Gabriel Garcia'))
    expect(authorNameKey('COLLEEN  HOOVER.')).toBe('colleen hoover')
    expect(authorNameKey('!!!')).toBe('')
    expect(authorNameKey('Colleen Hoover')).not.toBe(authorNameKey('Colleen McCullough'))
  })
})

describe('confirming the name in the search as it stands', () => {
  it('keeps the key, the best-known work and the spelling of the same author', () => {
    expect(retypedAuthor(picked, 'Rebecca Yarros')).toEqual(picked)
    expect(retypedAuthor(picked, 'yarros rebecca')).toEqual(picked)
  })

  it('makes another name, or a place that was typed, a name alone', () => {
    expect(retypedAuthor(picked, 'Rebecca Yarrow')).toEqual({ name: 'Rebecca Yarrow', olKey: null, topWork: null })
    expect(retypedAuthor(typed, 'Lotta Petersen')).toEqual(typed)
    expect(retypedAuthor({ name: '', olKey: null, topWork: null }, 'Neu')).toEqual({ name: 'Neu', olKey: null, topWork: null })
  })
})

describe('the list is checked before it is written', () => {
  it('takes up to ten names and leaves the blank places out', () => {
    expect(checkAuthors([{ name: ' ' }, picked, typed])).toEqual({})
    expect(checkAuthors(Array.from({ length: AUTOBUY_MAX }, (_, n) => ({ name: `Autor ${n}` }))).autobuyAuthors).toBeUndefined()
    expect(checkAuthors(Array.from({ length: AUTOBUY_MAX + 1 }, (_, n) => ({ name: `Autor ${n}` })))).toEqual({
      autobuyAuthors: 'Höchstens zehn Autor:innen.',
    })
  })

  it('holds the name and the top work to the database’s lengths', () => {
    expect(checkAuthors([{ name: 'x'.repeat(AUTOBUY_NAME_MAX) }])).toEqual({})
    expect(checkAuthors([{ name: 'x'.repeat(AUTOBUY_NAME_MAX + 1) }])).toEqual({
      autobuyAuthors: 'Jeder Name muss zwischen 1 und 120 Zeichen lang sein.',
    })
    expect(checkAuthors([{ name: 'Jane Austen', topWork: 'x'.repeat(AUTOBUY_TOP_WORK_MAX) }])).toEqual({})
    expect(checkAuthors([{ name: 'Jane Austen', topWork: 'x'.repeat(AUTOBUY_TOP_WORK_MAX + 1) }])).toEqual({
      autobuyAuthors: 'Das bekannteste Werk darf höchstens 200 Zeichen lang sein.',
    })
  })

  it('refuses the same author twice: once by key, once by the name in any word order', () => {
    expect(checkAuthors([picked, { ...picked, name: 'Yarros, Rebecca' }])).toEqual({
      autobuyAuthors: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
    })
    expect(checkAuthors([typed, { name: 'PETERSEN, lotta' }])).toEqual({
      autobuyAuthors: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
    })
    expect(checkAuthors([{ name: 'Jane Austen', olKey: 'OL7315784A' }, { name: 'J. Austen', olKey: 'OL7315784A' }])).toEqual({
      autobuyAuthors: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
    })
    // The same name twice is the same author even with two keys; two names are two authors.
    expect(checkAuthors([{ name: 'Lisa', olKey: 'OL1A' }, { name: 'Lisa', olKey: 'OL2A' }])).toEqual({
      autobuyAuthors: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
    })
    expect(checkAuthors([{ name: 'Lisa', olKey: 'OL1A' }, { name: 'Lise', olKey: 'OL2A' }])).toEqual({})
  })

  it('takes the names into „Mehr über dich“ as its own field', () => {
    expect(checkMore(form({ autobuyAuthors: [picked, typed] }))).toEqual({})
    expect(checkMore(form({ autobuyAuthors: [typed, { name: 'lotta petersen' }] })).autobuyAuthors).toBe(
      'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
    )
  })
})

describe('the form becomes one write', () => {
  it('leaves the blank places out and trims the names', () => {
    expect(authorInputs([{ name: '  Lotta Petersen  ', olKey: null, topWork: null }, { name: ' ', olKey: null, topWork: null }])).toEqual([
      { name: 'Lotta Petersen', olKey: null, topWork: null },
    ])
    const input = moreInput(form({ autobuyAuthors: [{ name: '', olKey: null, topWork: null }, picked] }))
    expect(input.autobuyAuthors).toEqual([picked])
  })

  it('leaves a form from before the field alone: no key, the stored list stays as it is', () => {
    const old = form()
    delete (old as Partial<MoreValues>).autobuyAuthors
    expect('autobuyAuthors' in moreInput(old)).toBe(false)
  })

  it('shows what it has at once (edit mode), with the nulls the profile rows carry', () => {
    const shown = moreShown(form({ autobuyAuthors: [{ name: ' Lotta Petersen ' }, picked] }))
    expect(shown.more.autobuyAuthors).toEqual([
      { name: 'Lotta Petersen', olKey: null, topWork: null },
      { name: 'Rebecca Yarros', olKey: 'OL7825177A', topWork: 'Iron Flame' },
    ])
    expect(shown.more.autobuyAuthors).toHaveLength(2)
  })

  it('shows the stored list for a write queued from before the field (the server keeps it)', () => {
    const old = { ...form(), autobuyAuthors: undefined } as unknown as MoreValues
    const stored = { ...NO_MORE, autobuyAuthors: [picked] }
    expect(moreShown(old, stored).more.autobuyAuthors).toEqual([picked])
    expect(moreShown(old).more.autobuyAuthors).toEqual([])
  })

  it('gives a draft kept from before the field its empty list', () => {
    const draft: Draft = {
      v: 1,
      sections: { more: { values: form({ readingLanguage: 'de' }), rev: 1 } },
      passed: null,
      seq: 1,
    }
    const values = formValues('more', null, draft) as MoreValues
    expect(values.autobuyAuthors).toEqual([])
    expect(values.readingLanguage).toBe('de')
  })
})

describe('the row the app reads', () => {
  it('takes the authors in her order, with what the search gave', () => {
    const more = moreFromRow({
      autobuy_authors: [
        { name: 'Rebecca Yarros', ol_key: 'OL7825177A', top_work: 'Iron Flame' },
        { name: 'Lotta Petersen' },
      ],
    })
    expect(more.autobuyAuthors).toEqual([
      { name: 'Rebecca Yarros', olKey: 'OL7825177A', topWork: 'Iron Flame' },
      { name: 'Lotta Petersen', olKey: null, topWork: null },
    ])
    expect(moreFromRow({}).autobuyAuthors).toEqual([])
    expect(NO_MORE.autobuyAuthors).toEqual([])
  })

  it('counts as „Mehr über dich“ on its own: an empty list is unknown, one name is answered', () => {
    expect(hasMore(NO_MORE)).toBe(false)
    expect(hasMore({ ...NO_MORE, autobuyAuthors: [typed] })).toBe(true)
    expect(hasMore({ ...NO_MORE, autobuyAuthors: [] })).toBe(false)
  })
})
