import { describe, expect, it } from 'vitest'
import { checkMore } from '@/data/checks'
import { formValues, emptyDraft, moreInput, moreShown, type MoreValues } from '@/data/draft'
import {
  graphemes,
  instagramUrl,
  isSingleEmoji,
  normaliseInstagram,
  parseEmojis,
  NO_HANDLES,
  NO_MORE,
} from '@/data/more'
import { explainProfileError, type OwnProfile } from '@/data/profile'

/**
 * "Mehr über dich" without the stack (app/data/more.ts, checks.ts, draft.ts):
 * the one-emoji rule, the Instagram handle, the form's checks and the write it
 * becomes. The database applies the same rules (profile_more_test.sql); the
 * round trip is in profile.test.ts.
 */

const empty = (): MoreValues => ({
  screens: ['', '', ''],
  subBooks: [
    { title: '', author: '' },
    { title: '', author: '' },
    { title: '', author: '' },
  ],
  readingLanguage: null,
  drinks: [],
  drinkOther: '',
  emojis: '',
  hobbies: [],
  hobbyOther: '',
  instagram: '',
  goodreads: '',
})

describe('one emoji', () => {
  it.each(['📚', '☕', '☕️', '✨', '❤️', '👍🏻', '👩🏽‍💻', '👨‍👩‍👧‍👦', '🇩🇪', '1️⃣', '#️⃣', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '™️'])('%s is one', (e) => {
    expect(isSingleEmoji(e)).toBe(true)
  })

  it.each(['', 'a', ':)', '📚📚', '🏽', '1', '‍', '📚‍'])('%j is not', (e) => {
    expect(isSingleEmoji(e)).toBe(false)
  })

  it('reads what she typed as characters, spaces dropped', () => {
    expect(graphemes('📚 👩🏽‍💻🇩🇪')).toEqual(['📚', '👩🏽‍💻', '🇩🇪'])
  })

  it('takes up to three distinct emojis, a repeat once, and says why not', () => {
    expect(parseEmojis('📚☕🌿')).toEqual({ emojis: ['📚', '☕', '🌿'], problem: null })
    expect(parseEmojis('📚📚☕')).toEqual({ emojis: ['📚', '☕'], problem: null })
    expect(parseEmojis('📚☕🌿✨')).toEqual({ emojis: [], problem: 'too_many' })
    expect(parseEmojis('📚 ok')).toEqual({ emojis: [], problem: 'not_emoji' })
    expect(parseEmojis('   ')).toEqual({ emojis: [], problem: null })
  })
})

describe('the Instagram handle', () => {
  it.each([
    ['@Lena.Liest', 'lena.liest'],
    ['  lena_liest  ', 'lena_liest'],
    ['https://www.instagram.com/lena.liest/?igsh=MWx', 'lena.liest'],
    ['instagram.com/lena', 'lena'],
    ['http://instagr.am/lena', 'lena'],
    ['', ''],
    ['lena liest', null],
    ['.lena', null],
    ['lena.', null],
    ['le..na', null],
    ['lena!', null],
    ['x'.repeat(31), null],
  ])('%j → %j', (typed, handle) => {
    expect(normaliseInstagram(typed)).toBe(handle)
  })

  it('links to the profile', () => {
    expect(instagramUrl('lena.liest')).toBe('https://instagram.com/lena.liest')
  })
})

describe('the step\'s checks', () => {
  it('passes an empty step: every field is optional', () => {
    expect(checkMore(empty())).toEqual({})
  })

  it('names each problem under its field, in the database\'s words', () => {
    const v = empty()
    v.screens = ['Fleabag', 'Fleabag', '']
    v.drinks = ['kaffee', 'andere']
    v.emojis = '📚 x'
    v.hobbies = ['yoga', 'andere']
    v.hobbyOther = 'x'.repeat(41)
    v.instagram = 'lena liest'
    v.goodreads = 'x'.repeat(41)
    v.subBooks[0]!.title = 'x'.repeat(121)
    const problems = checkMore(v)
    const sentence = (key: string) => explainProfileError(key).sentence
    expect(problems).toEqual({
      screens: sentence('profiles_top_screens_valid'),
      books: sentence('books_title_len'),
      drinkOther: sentence('profiles_drink_other_required'),
      emojis: sentence('profiles_emojis_valid'),
      hobbyOther: sentence('profiles_hobby_other_len'),
      instagram: sentence('instagram_invalid'),
      goodreads: sentence('goodreads_too_long'),
    })
    expect(explainProfileError('instagram_invalid').field).toBe('instagram')
    expect(explainProfileError('violates check constraint "profiles_emojis_valid"').field).toBe('emojis')
  })
})

describe('the write it becomes', () => {
  it('trims, drops the empty fields and keeps "Andere" only with its word', () => {
    const v = empty()
    v.screens = [' Fleabag ', '', 'Arcane']
    v.subBooks[1] = { title: ' Ulysses ', author: ' ' }
    v.readingLanguage = 'en'
    v.drinks = ['tee']
    v.drinkOther = 'left over'
    v.emojis = '📚 ☕'
    v.hobbies = ['andere']
    v.hobbyOther = ' Podcasts '
    v.instagram = ' @Lena '
    expect(moreInput(v)).toEqual({
      screens: ['Fleabag', 'Arcane'],
      subBooks: [
        { title: '', author: '' },
        { title: ' Ulysses ', author: ' ' },
        { title: '', author: '' },
      ],
      readingLanguage: 'en',
      drinks: ['tee'],
      drinkOther: null,
      emojis: ['📚', '☕'],
      hobbies: ['andere'],
      hobbyOther: 'Podcasts',
      instagram: '@Lena',
      goodreads: null,
    })
    // What the profile shows at once: the handle as the database will store it.
    expect(moreShown(v).handles).toEqual({ instagram: 'lena', goodreads: null })
    expect(moreShown(v).more.subBooks).toEqual([{ title: 'Ulysses', author: null }])
  })

  it('fills the form from the stored profile', () => {
    const p = {
      more: { ...NO_MORE, screens: ['Fleabag'], emojis: ['📚', '☕'], drinks: ['andere'], drinkOther: 'Chai' },
      handles: { ...NO_HANDLES, instagram: 'lena' },
    } as unknown as OwnProfile
    expect(formValues('more', p, emptyDraft())).toMatchObject({
      screens: ['Fleabag', '', ''],
      emojis: '📚 ☕',
      drinks: ['andere'],
      drinkOther: 'Chai',
      instagram: 'lena',
      goodreads: '',
    })
  })
})
