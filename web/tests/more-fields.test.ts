import { describe, expect, it } from 'vitest'
import { checkMore } from '@/data/checks'
import { emptyDraft, formValues, moreInput, moreShown, subHeight, type MoreValues } from '@/data/draft'
import {
  hasMore,
  moreFromRow,
  NO_MORE,
  parseSubCount,
  PET_NONE,
  PETS,
  READING_FORMATS,
  SUB_RANGES,
  subRangeOf,
} from '@/data/more'
import { explainProfileError, type OwnProfile } from '@/data/profile'
import { petNames, PET_LABELS, READING_FORMAT_LABELS, readingFormatNames, SUB_RANGE_LABELS, subSizeLine, subSizeShort } from '@/copy/more'

/**
 * Lese-Format, Haustiere and SuB-Höhe without the stack (app/data/more.ts, draft.ts, checks.ts, copy/more.ts): the
 * keys, the range an exact number falls in, the form's checks and the write the form becomes. The database holds
 * the same rules (profile_fields_formats_pets_sub_test.sql); the round trip is in profile.test.ts.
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
  instagram: '',
  goodreads: '',
  reado: '',
  storygraph: '',
  tiktok: '',
  ...more,
})

describe('SuB-Höhe: the range an exact number falls in', () => {
  it.each([
    [0, 'lt20'],
    [19, 'lt20'],
    [20, '20_50'],
    [49, '20_50'],
    [50, '50_100'],
    [99, '50_100'],
    [100, '100_200'],
    [199, '100_200'],
    [200, '200plus'],
    [9999, '200plus'],
  ])('%i is %s', (count, range) => {
    expect(subRangeOf(count)).toBe(range)
  })

  it('has a label for every range, in the order of the chips', () => {
    expect(SUB_RANGES.map((key) => SUB_RANGE_LABELS[key])).toEqual(['unter 20', '20–50', '50–100', '100–200', '200+'])
  })

  it.each([
    ['', null, false],
    ['  ', null, false],
    ['87', 87, false],
    [' 120 ', 120, false],
    ['0', 0, false],
    ['9999', 9999, false],
    ['abc', null, true],
    ['8 7', null, true],
    ['-3', null, true],
    ['1.5', null, true],
    ['12345', null, true],
  ])('reads %j as %j (problem: %s)', (text, count, problem) => {
    expect(parseSubCount(text)).toEqual({ count, problem })
  })

  it('writes the number and the range it falls in, or the chip alone', () => {
    expect(subHeight({ subRange: null, subCount: '87' })).toEqual({ subRange: '50_100', subCount: 87 })
    // A number wins over a chip that does not belong to it.
    expect(subHeight({ subRange: '200plus', subCount: '87' })).toEqual({ subRange: '50_100', subCount: 87 })
    expect(subHeight({ subRange: '100_200', subCount: '' })).toEqual({ subRange: '100_200', subCount: null })
    expect(subHeight({ subRange: null, subCount: '' })).toEqual({ subRange: null, subCount: null })
  })

  it('says it short in a row and in full on a profile', () => {
    expect(subSizeShort({ subRange: '50_100', subCount: 87 })).toBe('87')
    expect(subSizeShort({ subRange: '200plus', subCount: null })).toBe('200+')
    expect(subSizeShort({ subRange: null, subCount: null })).toBe('')
    expect(subSizeLine({ subRange: '50_100', subCount: 87 })).toBe('87 ungelesene Bücher')
    expect(subSizeLine({ subRange: 'lt20', subCount: 1 })).toBe('1 ungelesenes Buch')
    expect(subSizeLine({ subRange: 'lt20', subCount: null })).toBe('unter 20 ungelesene Bücher')
    expect(subSizeLine({ subRange: null, subCount: null })).toBe('')
  })
})

describe('Lese-Format and Haustiere: keys and words', () => {
  it('has a word for every key', () => {
    expect(READING_FORMATS.map((key) => READING_FORMAT_LABELS[key])).toEqual(['Print/Buch', 'eBook', 'Hörbuch'])
    expect([...PETS, PET_NONE].map((key) => PET_LABELS[key].name)).toEqual([
      'Hund',
      'Katze',
      'Kaninchen',
      'Vogel',
      'Fisch',
      'Pferd',
      'Reptil',
      'Keine',
    ])
    expect(PETS.every((key) => PET_LABELS[key].emoji !== '')).toBe(true)
  })

  it('reads the formats and pets as a profile lists them', () => {
    expect(readingFormatNames(['print', 'audio'])).toEqual(['Print/Buch', 'Hörbuch'])
    expect(petNames(['cat', 'rabbit'])).toEqual(['🐱 Katze', '🐰 Kaninchen'])
    expect(petNames(['none'])).toEqual(['Keine'])
  })
})

describe('the rows the database returns', () => {
  it('reads the four fields, in the app\'s order, and drops what it does not know', () => {
    expect(
      moreFromRow({ reading_formats: ['audio', 'comic', 'print'], pets: ['rabbit', 'unicorn', 'cat'], sub_range: '50_100', sub_count: 87 }),
    ).toMatchObject({ readingFormats: ['print', 'audio'], pets: ['cat', 'rabbit'], subRange: '50_100', subCount: 87 })
    expect(moreFromRow({ pets: ['none'], sub_range: 'huge' })).toMatchObject({ pets: ['none'], subRange: null, subCount: null })
  })

  it('reads a row without them (an older function) as not given', () => {
    expect(moreFromRow({})).toEqual(NO_MORE)
    expect(NO_MORE).toMatchObject({ readingFormats: [], pets: [], subRange: null, subCount: null })
  })

  it('counts them as something she told', () => {
    expect(hasMore({ ...NO_MORE, pets: ['none'] })).toBe(true)
    expect(hasMore({ ...NO_MORE, readingFormats: ['ebook'] })).toBe(true)
    expect(hasMore({ ...NO_MORE, subRange: 'lt20' })).toBe(true)
    expect(hasMore(NO_MORE)).toBe(false)
  })
})

describe('the step\'s checks', () => {
  it('lets every field stay empty', () => {
    expect(checkMore(form())).toEqual({})
  })

  it('refuses a format or an animal twice, and „Keine“ with an animal, in the database\'s sentences', () => {
    const twiceFormat = checkMore(form({ readingFormats: ['print', 'print'] }))
    expect(twiceFormat.readingFormats).toBe(explainProfileError('profiles_reading_formats_valid').sentence)
    expect(checkMore(form({ pets: ['cat', 'cat'] })).pets).toBe(explainProfileError('profiles_pets_valid').sentence)
    expect(checkMore(form({ pets: ['none', 'dog'] })).pets).toBe(explainProfileError('profiles_pets_none_alone').sentence)
    expect(checkMore(form({ pets: ['none'] }))).toEqual({})
  })

  it('refuses a number that is no number, or too big', () => {
    expect(checkMore(form({ subCount: 'viele' })).subCount).toBe(explainProfileError('profiles_sub_count_range').sentence)
    expect(checkMore(form({ subCount: '10000' })).subCount).toBeDefined()
    expect(checkMore(form({ subCount: '87' }))).toEqual({})
  })

  it('files the database\'s refusals under their fields', () => {
    expect(explainProfileError('profiles_pets_none_alone').field).toBe('pets')
    expect(explainProfileError('profiles_reading_formats_valid').field).toBe('readingFormats')
    expect(explainProfileError('profiles_sub_count_matches').field).toBe('subCount')
    expect(explainProfileError('profiles_sub_range_known').field).toBe('subRange')
  })
})

describe('the write it becomes', () => {
  it('sends the formats, the animals and the SuB-Höhe', () => {
    const input = moreInput(form({ readingFormats: ['print', 'audio'], pets: ['cat'], subRange: null, subCount: '87' }))
    expect(input).toMatchObject({ readingFormats: ['print', 'audio'], pets: ['cat'], subRange: '50_100', subCount: 87 })
  })

  it('reads a form from before these fields (a write still waiting in the queue) as not given', () => {
    const old = form() as Partial<MoreValues>
    delete old.readingFormats
    delete old.pets
    delete old.subRange
    delete old.subCount
    expect(moreInput(old as MoreValues)).toMatchObject({ readingFormats: [], pets: [], subRange: null, subCount: null })
    expect(checkMore(old as MoreValues)).toEqual({})
  })

  it('shows them on the profile at once', () => {
    const shown = moreShown(form({ readingFormats: ['ebook'], pets: ['none'], subCount: '120' })).more
    expect(shown).toMatchObject({ readingFormats: ['ebook'], pets: ['none'], subRange: '100_200', subCount: 120 })
  })

  it('fills the form from the stored profile, the number as text', () => {
    const p = {
      more: { ...NO_MORE, readingFormats: ['print'], pets: ['dog', 'cat'], subRange: '50_100', subCount: 87 },
      handles: { instagram: null, goodreads: null, reado: null, storygraph: null, tiktok: null },
    } as unknown as OwnProfile
    expect(formValues('more', p, emptyDraft())).toMatchObject({
      readingFormats: ['print'],
      pets: ['dog', 'cat'],
      subRange: '50_100',
      subCount: '87',
    })
    expect(formValues('more', null, emptyDraft())).toMatchObject({ readingFormats: [], pets: [], subRange: null, subCount: '' })
  })

  it('loads a draft kept from before these fields with them empty', () => {
    const draft = emptyDraft()
    const old = form() as Partial<MoreValues>
    delete old.readingFormats
    delete old.pets
    delete old.subRange
    delete old.subCount
    draft.sections.more = { values: old as MoreValues, rev: 1 } as never
    expect(formValues('more', null, draft)).toMatchObject({ readingFormats: [], pets: [], subRange: null, subCount: '' })
  })
})
