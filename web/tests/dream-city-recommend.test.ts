import { describe, expect, it } from 'vitest'
import { checkMore } from '@/data/checks'
import { emptyDraft, formValues, moreInput, moreShown, recommendInput, type MoreValues } from '@/data/draft'
import { DREAM_CITY_MAX, hasMore, moreFromRow, NO_MORE, RECOMMEND_NOTE_MAX, type RecommendedBook } from '@/data/more'
import { explainProfileError, type OwnProfile } from '@/data/profile'
import { groupOf, isEditRow, rowOfRefusal } from '@/data/profileEdit'
import { profileEditCopy } from '@/copy/profileEdit'

/**
 * „Würde gern mal leben in“ and „Empfiehlt jedem“ without the stack (app/data/more.ts, draft.ts, checks.ts,
 * profileEdit.ts): how the rows the database returns are read, the form's checks, the write the form becomes and
 * what the profile shows of it at once. The database holds the same limits (profile_dream_city_recommendation_test.sql);
 * the round trip is in profile.test.ts.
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
  tiktok: '',
  ...more,
})

const book: RecommendedBook = {
  title: 'Die Mitternachtsbibliothek',
  author: 'Matt Haig',
  cover: 'https://covers.test/books/abc.jpg',
  isbn: '9783426309008',
  blurb: 'Zwischen Leben und Tod.',
  note: 'Hat mich getröstet.',
}
const row = { title: book.title, author: 'Matt Haig', isbn: book.isbn, blurb: book.blurb, note: ' Hat mich getröstet. ', cover: book.cover }

describe('the rows the database returns', () => {
  it('reads the city and the book, the cover as the URL of our copy', () => {
    const more = moreFromRow(
      { dream_city: ' Lissabon ', recommended_book: { ...book, cover: 'books/0123456789abcdef0123456789abcdef.jpg' } },
      (path) => `https://covers.test/${path}`,
    )
    expect(more.dreamCity).toBe('Lissabon')
    expect(more.recommend).toEqual({ ...book, cover: 'https://covers.test/books/0123456789abcdef0123456789abcdef.jpg' })
  })

  it('reads a row without them (an older function, nothing given) as not given', () => {
    expect(moreFromRow({})).toEqual(NO_MORE)
    expect(moreFromRow({ dream_city: '  ', recommended_book: null })).toMatchObject({ dreamCity: null, recommend: null })
    expect(moreFromRow({ recommended_book: { title: 'Emma' } }).recommend).toEqual({
      title: 'Emma',
      author: null,
      cover: null,
      isbn: null,
      blurb: null,
      note: null,
    })
  })

  it('counts them as something she told', () => {
    expect(hasMore(NO_MORE)).toBe(false)
    expect(hasMore({ ...NO_MORE, dreamCity: 'Lissabon' })).toBe(true)
    expect(hasMore({ ...NO_MORE, recommend: book })).toBe(true)
  })
})

describe('the step\'s checks', () => {
  it('lets both stay empty and takes the limits themselves', () => {
    expect(checkMore(form())).toEqual({})
    expect(checkMore(form({ dreamCity: 'x'.repeat(DREAM_CITY_MAX), recommend: { ...row, note: 'x'.repeat(RECOMMEND_NOTE_MAX) } }))).toEqual({})
    expect(checkMore(form({ dreamCity: ' ', recommend: { title: ' ', author: '', note: 'x'.repeat(500) } }))).toEqual({})
  })

  it('refuses a city, a sentence or a title that is too long, in the database\'s sentences', () => {
    expect(checkMore(form({ dreamCity: 'x'.repeat(DREAM_CITY_MAX + 1) }))).toEqual({
      dreamCity: 'Die Stadt darf höchstens 60 Zeichen lang sein.',
    })
    expect(checkMore(form({ recommend: { ...row, note: 'x'.repeat(RECOMMEND_NOTE_MAX + 1) } }))).toEqual({
      recommend: 'Dein Satz darf höchstens 200 Zeichen lang sein.',
    })
    expect(checkMore(form({ recommend: { ...row, title: 'x'.repeat(201) } })).recommend).toBe('Der Titel muss zwischen 1 und 200 Zeichen lang sein.')
  })

  it('files the database\'s refusals under their fields and rows', () => {
    expect(explainProfileError('dream_city_too_long').field).toBe('dreamCity')
    expect(explainProfileError('new row violates check constraint "profiles_dream_city_len"').field).toBe('dreamCity')
    expect(explainProfileError('recommended_books_note_len').field).toBe('recommend')
    expect(explainProfileError('recommended_books_cover_path').field).toBe('recommend')
    expect(rowOfRefusal('more', 'dreamCity')).toBe('dreamcity')
    expect(rowOfRefusal('more', 'recommend')).toBe('recommend')
  })

  it('has rows for both, in the groups the page shows them in', () => {
    expect(isEditRow('dreamcity') && isEditRow('recommend')).toBe(true)
    expect(groupOf('dreamcity')).toBe('about')
    expect(groupOf('recommend')).toBe('books')
    expect(profileEditCopy.rows.dreamcity).toBeTruthy()
    expect(profileEditCopy.sheets.recommend.title).toBeTruthy()
  })
})

describe('the write it becomes', () => {
  it('sends the city trimmed, and the book with her sentence trimmed', () => {
    const input = moreInput(form({ dreamCity: '  Lissabon ', recommend: { ...row, coverSource: 'https://books.test/c.jpg' } }))
    expect(input.dreamCity).toBe('Lissabon')
    expect(input.recommend).toEqual({
      title: 'Die Mitternachtsbibliothek',
      author: 'Matt Haig',
      coverSource: 'https://books.test/c.jpg',
      isbn: '9783426309008',
      blurb: 'Zwischen Leben und Tod.',
      note: 'Hat mich getröstet.',
    })
  })

  it('sends a blank city and no book as „nothing“, and an author or sentence left blank as none', () => {
    expect(moreInput(form({ dreamCity: '  ', recommend: null }))).toMatchObject({ dreamCity: null, recommend: null })
    expect(moreInput(form({ recommend: { title: '  ', author: '', note: 'x' } })).recommend).toBeNull()
    expect(recommendInput({ title: 'Emma', author: ' ', note: ' ' })).toEqual({ title: 'Emma', author: null, note: null })
    expect(recommendInput(undefined)).toBeNull()
  })

  it('leaves both out of a form from before the fields: the stored ones stay', () => {
    const input = moreInput(form())
    expect('dreamCity' in input).toBe(false)
    expect('recommend' in input).toBe(false)
  })

  it('shows them on the profile at once, the cover she just picked, else the one the book already has', () => {
    const picked = moreShown(form({ dreamCity: 'Lissabon', recommend: { ...row, cover: null, coverSource: 'https://books.test/c.jpg' } }), null, () => 'blob:picked').more
    expect(picked.dreamCity).toBe('Lissabon')
    expect(picked.recommend).toMatchObject({ title: book.title, cover: 'blob:picked', note: 'Hat mich getröstet.' })
    expect(moreShown(form({ recommend: row })).more.recommend?.cover).toBe(book.cover)
    const kept = moreShown(form({ recommend: { ...row, cover: null } }), { ...NO_MORE, recommend: book }).more
    expect(kept.recommend?.cover).toBe(book.cover)
    expect(moreShown(form({ recommend: null })).more.recommend).toBeNull()
  })

  it('shows what is stored when the form has neither (a form from before the fields)', () => {
    expect(moreShown(form(), { ...NO_MORE, dreamCity: 'Lissabon', recommend: book }).more).toMatchObject({ dreamCity: 'Lissabon', recommend: book })
  })
})

describe('the form from the stored profile and from a draft', () => {
  const p = {
    more: { ...NO_MORE, dreamCity: 'Lissabon', recommend: book },
    handles: { instagram: null, goodreads: null, reado: null, tiktok: null, fable: null, bookie: null },
  } as unknown as OwnProfile

  it('fills the form from the stored profile', () => {
    expect(formValues('more', p, emptyDraft())).toMatchObject({ dreamCity: 'Lissabon', recommend: { title: book.title, author: 'Matt Haig', note: book.note, cover: book.cover } })
    expect(formValues('more', null, emptyDraft())).toMatchObject({ dreamCity: '', recommend: null })
  })

  it('loads a draft kept from before the fields with what is stored (so a save keeps it)', () => {
    const draft = emptyDraft()
    draft.sections.more = { values: form(), rev: 1 } as never
    expect(formValues('more', p, draft)).toMatchObject({ dreamCity: 'Lissabon', recommend: { title: book.title } })
  })

  it('keeps a draft that has them as it is, a removed book included', () => {
    const draft = emptyDraft()
    draft.sections.more = { values: form({ dreamCity: '', recommend: null }), rev: 1 } as never
    expect(formValues('more', p, draft)).toMatchObject({ dreamCity: '', recommend: null })
  })
})
