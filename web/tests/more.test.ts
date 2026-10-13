import { describe, expect, it } from 'vitest'
import { checkMore, checkScreens } from '@/data/checks'
import { formValues, emptyDraft, moreInput, moreShown, screenRowsFrom, type MoreValues, type ScreenRow } from '@/data/draft'
import {
  goodreadsLink,
  goodreadsProblem,
  graphemes,
  hasHandles,
  instagramUrl,
  isSingleEmoji,
  normaliseInstagram,
  normaliseReado,
  normaliseBookie,
  normaliseFable,
  normaliseTiktok,
  parseEmojis,
  platformUrl,
  NO_HANDLES,
  NO_MORE,
} from '@/data/more'
import { explainProfileError, type OwnProfile } from '@/data/profile'
import { SCREENS_MAX } from '@/data/more'

/**
 * "Mehr über dich" without the stack (app/data/more.ts, checks.ts, draft.ts):
 * the one-emoji rule, the Instagram handle, the form's checks and the write it
 * becomes. The database applies the same rules (profile_more_test.sql); the
 * round trip is in profile.test.ts.
 */

/** One place of the Serien & Filme list: a title as typed unless `more` says it is a TMDB entry. */
const row = (title: string, more: Partial<ScreenRow> = {}): ScreenRow => ({ title, kind: null, tmdbId: null, year: null, cover: null, ...more })

const empty = (): MoreValues => ({
  screens: [],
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
  readingFormats: [],
  pets: [],
  subRange: null,
  subCount: '',
  instagram: '',
  goodreads: '',
  reado: '',
  tiktok: '',
  fable: '',
  bookie: '',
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

// The same rules as public.normalise_tiktok / _fable / _bookie / _reado (supabase/tests/profile_job_links_test.sql).
describe('the TikTok username', () => {
  it.each([
    ['@Lena.Liest', 'lena.liest'],
    ['https://www.tiktok.com/@Lena.Liest?lang=de', 'lena.liest'],
    ['tiktok.com/@lena_1/video/123', 'lena_1'],
    ['https://vm.tiktok.com/@lena', 'lena'],
    ['.lena', '.lena'],
    ['a'.repeat(24), 'a'.repeat(24)],
    ['', ''],
    ['a', null],
    ['a'.repeat(25), null],
    ['lena.', null],
    ['lena-liest', null],
    ['lena liest', null],
  ])('%j → %j', (typed, name) => {
    expect(normaliseTiktok(typed)).toBe(name)
  })
})

describe('the Fable profile', () => {
  it.each([
    ['https://fable.co/fabler/Nela-138806641854?referralID=XCAdmY4Pth', 'nela-138806641854'],
    ['fable.co/fabler/sissi-and-the-books-336607721667', 'sissi-and-the-books-336607721667'],
    ['nela-138806641854', 'nela-138806641854'],
    ['', ''],
    ['nela', null],
    ['https://fable.co/', null],
    ['@lena_liest', null],
    ['lena-12', null],
  ])('%j → %j', (typed, slug) => {
    expect(normaliseFable(typed)).toBe(slug)
  })
})

describe('the Bookie profile link', () => {
  it.each([
    ['www.bookie.de/profil/lena', 'https://www.bookie.de/profil/lena'],
    ['http://bookie.de/u/lena?x=1#top', 'https://bookie.de/u/lena?x=1'],
    ['', ''],
    ['https://bookie.de/', null],
    ['https://bookie.de.evil.example/x', null],
    ['https://example.com/bookie.de/x', null],
    ['https://links.bookietheapp.de/profile/anna96', 'anna96'],
    ['links.bookietheapp.de/profile/Anna96/?x=1#top', 'Anna96'],
    ['www.links.bookietheapp.de/profile/anna96', 'anna96'],
    ['anna96', 'anna96'],
    ['@anna96', 'anna96'],
    ['https://links.bookietheapp.de/', null],
    ['https://example.com/profile/anna96', null],
    ['anna 96!', null],
    ['bookie.de', null],
  ])('%j → %j', (typed, link) => {
    expect(normaliseBookie(typed)).toBe(link)
  })
})

describe('the READO name', () => {
  it.each([
    ['https://reado.app/de/profile/Lena_Liest', 'Lena_Liest'],
    ['reado.app/en/profile/_readabook_._', '_readabook_._'],
    ['  @Lena-Liest ', 'Lena-Liest'],
    ['', ''],
    ['@lena liest', null],
    ['reado.app/de', null],
    ['a'.repeat(41), null],
  ])('%j → %j', (typed, name) => {
    expect(normaliseReado(typed)).toBe(name)
  })
})

describe('where a platform\'s value leads', () => {
  it('builds the profile address of a name, and takes Goodreads\' link as it is', () => {
    expect(platformUrl('instagram', 'lena.liest')).toBe('https://instagram.com/lena.liest')
    expect(platformUrl('tiktok', 'lena.liest')).toBe('https://www.tiktok.com/@lena.liest')
    expect(platformUrl('fable', 'nela-138806641854')).toBe('https://fable.co/fabler/nela-138806641854')
    expect(platformUrl('bookie', 'https://bookie.de/profil/lena')).toBe('https://bookie.de/profil/lena')
    expect(platformUrl('bookie', 'anna96')).toBe('https://links.bookietheapp.de/profile/anna96')
    expect(platformUrl('reado', 'Lena_Liest')).toBe('https://reado.app/de/profile/Lena_Liest')
    expect(platformUrl('goodreads', 'goodreads.com/user/show/1-lena')).toBe('https://goodreads.com/user/show/1-lena')
  })

  it('leads nowhere for a Goodreads name or nothing', () => {
    expect(platformUrl('goodreads', 'Lena B.')).toBeNull()
    expect(platformUrl('goodreads', 'https://example.com/lena')).toBeNull()
    expect(platformUrl('tiktok', ' ')).toBeNull()
    expect(platformUrl('reado', null)).toBeNull()
  })

  it('knows when she gave a link at all', () => {
    expect(hasHandles(NO_HANDLES)).toBe(false)
    expect(hasHandles({ ...NO_HANDLES, tiktok: 'lena' })).toBe(true)
    expect(hasHandles({ ...NO_HANDLES, reado: 'lena' })).toBe(true)
  })
})

describe('the step\'s checks', () => {
  it('passes an empty step: every field is optional', () => {
    expect(checkMore(empty())).toEqual({})
  })

  it('names each problem under its field, in the database\'s words', () => {
    const v = empty()
    v.screens = [row('Fleabag'), row('Fleabag'), row('')]
    v.drinks = ['kaffee', 'andere']
    v.emojis = '📚 x'
    v.hobbies = ['yoga', 'andere']
    v.hobbyOther = 'x'.repeat(41)
    v.instagram = 'lena liest'
    v.goodreads = 'x'.repeat(41)
    v.reado = 'lena liest'
    v.tiktok = 'lena.'
    v.fable = 'lena'
    v.bookie = 'https://example.com/lena'
    v.subBooks[0]!.title = 'x'.repeat(121)
    const problems = checkMore(v)
    const sentence = (key: string) => explainProfileError(key).sentence
    expect(problems).toEqual({
      screens: sentence('screens_duplicate'),
      books: sentence('books_title_len'),
      drinkOther: sentence('profiles_drink_other_required'),
      emojis: sentence('profiles_emojis_valid'),
      hobbyOther: sentence('profiles_hobby_other_len'),
      instagram: sentence('instagram_invalid'),
      goodreads: sentence('goodreads_too_long'),
      reado: sentence('reado_invalid'),
      tiktok: sentence('tiktok_invalid'),
      fable: sentence('fable_invalid'),
      bookie: sentence('bookie_invalid'),
    })
    expect(explainProfileError('instagram_invalid').field).toBe('instagram')
    expect(explainProfileError('violates check constraint "profiles_emojis_valid"').field).toBe('emojis')
  })
})

describe('Goodreads: a link, or a legacy name', () => {
  it('takes a name up to 40 characters, a link to Goodreads up to 200', () => {
    expect(goodreadsProblem('')).toBeNull()
    expect(goodreadsProblem('  Lena B. ')).toBeNull()
    expect(goodreadsProblem('x'.repeat(41))).toBe('goodreads_too_long')
    expect(goodreadsProblem('https://www.goodreads.com/user/show/12345678-lena-liest-sehr-gerne-und-viel')).toBeNull()
    expect(goodreadsProblem('goodreads.com/user/show/12345678-lena')).toBeNull()
    expect(goodreadsProblem('http://m.goodreads.com/lena')).toBeNull()
    // Only begins like READO: a name.
    expect(goodreadsProblem('readobooks fan')).toBeNull()
    for (const bad of [
      // A READO link has its own field.
      'reado.app/de/profile/lena_liest',
      'https://reado.app/de/profile/lena_liest',
      'https://example.com/lena',
      'https://goodreads.com.evil.example/x',
      'goodreads.com/user/show/1 lena',
      `https://goodreads.com/${'x'.repeat(180)}`,
      'https://user@goodreads.com/x',
    ]) {
      expect(goodreadsProblem(bad)).toBe('goodreads_link_invalid')
    }
    const v = empty()
    v.goodreads = 'https://example.com/lena'
    expect(checkMore(v)).toEqual({ goodreads: explainProfileError('goodreads_link_invalid').sentence })
    expect(explainProfileError('goodreads_link_invalid').field).toBe('goodreads')
  })

  it('shows a link as a link, short, and a name as text', () => {
    expect(goodreadsLink('Lena B.')).toBeNull()
    expect(goodreadsLink('https://example.com/lena')).toBeNull()
    expect(goodreadsLink(' https://www.goodreads.com/user/show/12345678-lena ')).toEqual({
      href: 'https://www.goodreads.com/user/show/12345678-lena',
      site: 'Goodreads',
      name: null,
    })
    expect(goodreadsLink('goodreads.com/lenaliest')).toEqual({
      href: 'https://goodreads.com/lenaliest',
      site: 'Goodreads',
      name: 'lenaliest',
    })
    expect(goodreadsLink('reado.app/de/profile/lena_liest')).toBeNull()
  })
})

describe('Lieblings-Serien & Filme: none to ten', () => {
  const titles = (n: number) => Array.from({ length: n }, (_, i) => row(`Titel ${i + 1}`))
  const sentence = (key: string) => explainProfileError(key).sentence

  it('lets any number from none to ten stand: there is no minimum', () => {
    for (const n of [0, 1, 2, 3, 10]) expect(checkScreens(titles(n))).toEqual({})
    expect(checkMore({ ...empty(), screens: titles(2) })).toEqual({})
  })

  it('refuses an eleventh, with a sentence of its own', () => {
    expect(checkScreens(titles(11))).toEqual({ screens: sentence('screens_too_many') })
  })

  it('no longer knows the minimum of three', () => {
    expect(SCREENS_MAX).toBe(10)
    expect(explainProfileError('screens_min_three').sentence).not.toMatch(/mindestens drei/)
  })

  it('refuses the same title or the same TMDB entry twice, and a title that is too long', () => {
    expect(checkScreens([row('Dark'), row(' dark '), row('Arcane')])).toEqual({ screens: sentence('screens_duplicate') })
    const entry = { kind: 'tv', tmdbId: 5 } as const
    expect(checkScreens([row('Dune', entry), row('Dünen', entry), row('Arcane')])).toEqual({ screens: sentence('screens_duplicate') })
    // A film and a series of one id are two entries.
    expect(checkScreens([row('Dune', { kind: 'movie', tmdbId: 5 }), row('Dünen', entry), row('Arcane')])).toEqual({})
    expect(checkScreens([row('x'.repeat(121)), row('a'), row('b')])).toEqual({ screens: sentence('screens_title_len') })
  })

  it('reads a draft kept from before the search, where the titles were text', () => {
    expect(screenRowsFrom(['Fleabag', '', ' '])).toEqual([{ title: 'Fleabag', kind: null, tmdbId: null, year: null, cover: null }])
    expect(screenRowsFrom([row('Dark', { kind: 'tv', tmdbId: 70523 })])).toMatchObject([{ title: 'Dark', kind: 'tv', tmdbId: 70523 }])
    expect(screenRowsFrom(undefined)).toEqual([])
    const draft = emptyDraft()
    draft.sections.more = { rev: 1, values: { ...empty(), screens: ['Fleabag'] as unknown as ScreenRow[] } }
    expect(formValues('more', null, draft).screens).toEqual([{ title: 'Fleabag', kind: null, tmdbId: null, year: null, cover: null }])
  })
})

describe('the write it becomes', () => {
  it('trims, drops the empty fields and keeps "Andere" only with its word', () => {
    const v = empty()
    v.screens = [row(' Fleabag '), row(''), row('Arcane', { kind: 'tv', tmdbId: 1, year: 2021, posterSource: '/abc12.jpg' })]
    v.subBooks[1] = { title: ' Ulysses ', author: ' ' }
    v.readingLanguage = 'en'
    v.drinks = ['tee']
    v.drinkOther = 'left over'
    v.emojis = '📚 ☕'
    v.hobbies = ['andere']
    v.hobbyOther = ' Podcasts '
    v.instagram = ' @Lena '
    expect(moreInput(v)).toEqual({
      screens: [
        { title: 'Fleabag', kind: null, tmdbId: null, year: null },
        { title: 'Arcane', kind: 'tv', tmdbId: 1, year: 2021, posterSource: '/abc12.jpg' },
      ],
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
      readingFormats: [],
      pets: [],
      subRange: null,
      subCount: null,
      instagram: '@Lena',
      goodreads: null,
      reado: null,
      tiktok: null,
      fable: null,
      bookie: null,
    })
    // What the profile shows at once: the handle as the database will store it.
    expect(moreShown(v).handles).toEqual({ ...NO_HANDLES, instagram: 'lena' })
    expect(moreShown(v).more.subBooks).toEqual([{ title: 'Ulysses', author: null }])
  })

  it('fills the form from the stored profile', () => {
    const p = {
      more: { ...NO_MORE, screens: [{ title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016, cover: null }], emojis: ['📚', '☕'], drinks: ['andere'], drinkOther: 'Chai' },
      handles: { ...NO_HANDLES, instagram: 'lena' },
    } as unknown as OwnProfile
    expect(formValues('more', p, emptyDraft())).toMatchObject({
      screens: [{ title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016, cover: null }],
      emojis: '📚 ☕',
      drinks: ['andere'],
      drinkOther: 'Chai',
      instagram: 'lena',
      goodreads: '',
    })
  })

  it('writes the five links as they stand in their fields', () => {
    const v = empty()
    v.goodreads = 'https://www.goodreads.com/lena'
    v.reado = 'lena_liest'
    v.tiktok = '@lena.liest'
    v.fable = ' https://fable.co/fabler/lena-123456789 '
    v.bookie = 'bookie.de/profil/lena'
    expect(moreInput(v)).toMatchObject({
      goodreads: 'https://www.goodreads.com/lena',
      reado: 'lena_liest',
      tiktok: '@lena.liest',
      fable: 'https://fable.co/fabler/lena-123456789',
      bookie: 'bookie.de/profil/lena',
    })
    expect(moreShown(v).handles).toEqual({
      instagram: null,
      goodreads: 'https://www.goodreads.com/lena',
      reado: 'lena_liest',
      tiktok: 'lena.liest',
      fable: 'lena-123456789',
      bookie: 'https://bookie.de/profil/lena',
    })
    // A draft kept from before the new links has none of them.
    delete v.reado
    delete v.tiktok
    delete v.fable
    delete v.bookie
    expect(moreInput(v)).toMatchObject({ reado: null, tiktok: null, fable: null, bookie: null })
  })

  it('shows each stored link in its own field', () => {
    const both = { more: NO_MORE, handles: { ...NO_HANDLES, goodreads: 'https://goodreads.com/lena', reado: 'Lena_Liest' } } as unknown as OwnProfile
    expect(formValues('more', both, emptyDraft())).toMatchObject({ goodreads: 'https://goodreads.com/lena', reado: 'Lena_Liest' })
    const readoOnly = { more: NO_MORE, handles: { ...NO_HANDLES, reado: 'Lena_Liest' } } as unknown as OwnProfile
    expect(formValues('more', readoOnly, emptyDraft())).toMatchObject({ goodreads: '', reado: 'Lena_Liest' })
  })
})
