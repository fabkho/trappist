import { describe, expect, it } from 'vitest'
import { feedBook } from '@/copy/feedBook'
import { startsLabel } from '@/components/feed/time'
import {
  bookDraftProblem,
  bookPayload,
  bookProgress,
  joinerNames,
  newBookDraft,
  pageNumber,
  shelfHint,
  starsText,
  toFeedBook,
  translateFeedError,
  type BookDraft,
  type FeedBook,
  type FeedBookRow,
} from '@/data/feed'

/**
 * The book posts' pure rules (data/feedBook.ts, components/feed/time.ts): the row as the app's book, the bar and the stars,
 * the shelf hint, the draft in the composer with its checks and its payload, and the start day's words. Who may read
 * and join is the database's: supabase/tests/feed_book_posts_test.sql; the calls are tests/feed-book.test.ts.
 */

const client = { storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) } } as never

const row = (over: Partial<FeedBookRow> = {}): FeedBookRow => ({
  status: 'reading',
  title: 'Der Zauberberg',
  author: 'Thomas Mann',
  cover: null,
  isbn: null,
  blurb: null,
  progress_page: 320,
  page_count: 1008,
  rating: null,
  verdict: null,
  starts_on: null,
  quote: null,
  quote_page: null,
  joined: false,
  join_count: 0,
  joiners: [],
  ...over,
})

const draft = (over: Partial<BookDraft> = {}): BookDraft => ({
  ...newBookDraft(),
  book: { title: 'Homo faber', author: 'Max Frisch', source: 'https://example.test/c.jpg', isbn: '9783518368541', blurb: ' Ein Ingenieur. ' },
  ...over,
})

describe('toFeedBook', () => {
  it('maps the row, with the cover as our copy’s public URL', () => {
    const book = toFeedBook(client, row({ cover: 'books/0123456789abcdef0123456789abcdef.jpg' }))!
    expect(book).toMatchObject({ status: 'reading', title: 'Der Zauberberg', author: 'Thomas Mann', progressPage: 320, pageCount: 1008, joined: false, joinCount: 0 })
    expect(book.cover).toBe('https://cdn.test/books/0123456789abcdef0123456789abcdef.jpg')
  })

  it('is null for no row and for a status this build does not know', () => {
    expect(toFeedBook(client, null)).toBeNull()
    expect(toFeedBook(client, undefined)).toBeNull()
    expect(toFeedBook(client, row({ status: 'abandoned' }))).toBeNull()
  })

  it('maps the joiners', () => {
    const book = toFeedBook(client, row({ status: 'buddy', join_count: 4, joiners: [{ id: 'm1', name: 'Lena Voss', avatar_path: null, updated_at: null }, { id: 'm2', name: null, avatar_path: null, updated_at: null }] }))!
    expect(book.joinCount).toBe(4)
    expect(book.joiners.map((j) => [j.memberId, j.name, j.avatarUrl])).toEqual([['m1', 'Lena Voss', null], ['m2', '', null]])
  })
})

describe('what the card shows', () => {
  const book = (over: Partial<FeedBook> = {}) => toFeedBook(client, row(over as never))!

  it('draws the bar only with page and total', () => {
    expect(bookProgress(book())).toBeCloseTo(320 / 1008)
    expect(bookProgress(book({ page_count: null } as never))).toBeNull()
    expect(bookProgress(book({ progress_page: null, page_count: null } as never))).toBeNull()
    expect(bookProgress({ progressPage: 500, pageCount: 400 })).toBe(1)
  })

  it('writes the stars as text', () => {
    expect(starsText(4)).toBe('★★★★☆')
    expect(starsText(5)).toBe('★★★★★')
    expect(starsText(null)).toBe('☆☆☆☆☆')
    expect(starsText(9)).toBe('★★★★★')
  })

  it('names the first two joiners and counts the rest, her own as „Du“', () => {
    const b = book({ join_count: 5, joiners: [{ id: 'me', name: 'Ida Brandt', avatar_path: null, updated_at: null }, { id: 'm2', name: 'Lena Voss', avatar_path: null, updated_at: null }, { id: 'm3', name: 'Sofia Ahlers', avatar_path: null, updated_at: null }] } as never)
    expect(joinerNames(b, 'me', 'Du')).toEqual({ names: ['Du', 'Lena'], more: 3 })
    expect(joinerNames(b, null, 'Du')).toEqual({ names: ['Ida', 'Lena'], more: 3 })
    expect(joinerNames(book(), null, 'Du')).toEqual({ names: [], more: 0 })
  })
})

describe('the joiner line (feedBook.buddy.who)', () => {
  const who = feedBook.buddy.who
  it('lists the names with „und“ before the last', () => {
    expect(who(['Mira'], 0)).toBe('Mira ist dabei')
    expect(who(['Mira', 'Jonas'], 0)).toBe('Mira und Jonas sind dabei')
    expect(who(['Mira', 'Jonas', 'Lena'], 0)).toBe('Mira, Jonas und Lena sind dabei')
    expect(who(['Mira', 'Jonas'], 3)).toBe('Mira, Jonas und 3 weitere sind dabei')
    expect(who(['Mira'], 3)).toBe('Mira und 3 weitere sind dabei')
  })
  it('puts her last as „du“ and says „seid“', () => {
    expect(who(['Du'], 0)).toBe('Du bist dabei')
    expect(who(['Du', 'Mira'], 0)).toBe('Mira und du seid dabei')
    expect(who(['Mira', 'Du'], 0)).toBe('Mira und du seid dabei')
    expect(who(['Mira', 'Jonas', 'Du'], 0)).toBe('Mira, Jonas und du seid dabei')
    expect(who(['Du', 'Mira'], 3)).toBe('Mira, du und 3 weitere seid dabei')
    expect(who(['Du'], 3)).toBe('Du und 3 weitere seid dabei')
  })
  it('says nothing for nobody', () => {
    expect(who([], 0)).toBe('')
  })
})

describe('shelfHint', () => {
  const shelves = {
    sub: [{ title: 'Der Zauberberg', author: 'Thomas Mann' }],
    top: [{ title: 'Homo Faber', author: 'Max Frisch' }, { title: 'Emma', author: null }],
  }

  it('finds a book on her SuB first, then among her Lieblingsbücher', () => {
    expect(shelfHint({ title: 'Der Zauberberg', author: 'Thomas Mann' }, shelves)).toBe('sub')
    expect(shelfHint({ title: 'Homo faber', author: 'Max Frisch' }, shelves)).toBe('top')
    expect(shelfHint({ title: 'Homo faber', author: 'Max Frisch' }, { sub: shelves.top, top: shelves.top })).toBe('sub')
  })

  it('folds case, accents, spacing and the order of an author’s name', () => {
    expect(shelfHint({ title: '  DER  ZAUBERBERG ', author: 'Mann, Thomas' }, shelves)).toBe('sub')
    expect(shelfHint({ title: 'Der Zauberberg', author: 'Thomas Mann' }, { sub: [{ title: 'Der Zauberbérg', author: 'Thomas Mann' }], top: [] })).toBe('sub')
  })

  it('takes the title alone when one side has no author, and never a different author', () => {
    expect(shelfHint({ title: 'Emma', author: 'Jane Austen' }, shelves)).toBe('top')
    expect(shelfHint({ title: 'Emma', author: null }, shelves)).toBe('top')
    expect(shelfHint({ title: 'Homo faber', author: 'Somebody Else' }, shelves)).toBeNull()
    expect(shelfHint({ title: 'Verity', author: 'Colleen Hoover' }, shelves)).toBeNull()
    expect(shelfHint({ title: '', author: null }, shelves)).toBeNull()
  })
})

describe('pageNumber', () => {
  it('takes digits from 1 to 10000', () => {
    expect(pageNumber('120')).toBe(120)
    expect(pageNumber(' 7 ')).toBe(7)
    expect(pageNumber('10000')).toBe(10000)
    for (const bad of ['', '0', '10001', '12a', '-3', '1.5']) expect(pageNumber(bad)).toBeNull()
  })
})

describe('bookDraftProblem', () => {
  const now = new Date('2026-10-15T12:00:00')

  it('wants a book first', () => {
    expect(bookDraftProblem(newBookDraft(), now)).toBe('book')
    expect(bookDraftProblem(draft(), now)).toBeNull()
  })

  it('checks the pages of a reading post: optional, but not a total without a page, and not further than the end', () => {
    expect(bookDraftProblem(draft({ page: '120', pageCount: '380' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ page: '120' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ pageCount: '380' }), now)).toBe('progress')
    expect(bookDraftProblem(draft({ page: '400', pageCount: '380' }), now)).toBe('progress')
    expect(bookDraftProblem(draft({ page: '0' }), now)).toBe('progress')
  })

  it('asks nothing of the pages once the status is another', () => {
    expect(bookDraftProblem(draft({ status: 'next', page: '999999', pageCount: 'x' }), now)).toBeNull()
  })

  it('checks a finished post’s verdict', () => {
    expect(bookDraftProblem(draft({ status: 'finished', rating: 4, verdict: 'Gut.' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'finished' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'finished', verdict: 'v'.repeat(141) }), now)).toBe('rating')
  })

  it('checks a call’s start day: none, yesterday to a year ahead', () => {
    expect(bookDraftProblem(draft({ status: 'buddy' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'buddy', startsOn: '2026-11-01' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'buddy', startsOn: '2026-10-14' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'buddy', startsOn: '2026-10-13' }), now)).toBe('date')
    expect(bookDraftProblem(draft({ status: 'buddy', startsOn: '2027-10-15' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'buddy', startsOn: '2027-10-16' }), now)).toBe('date')
  })

  it('wants a passage for a quote, up to 400 characters, with a page that is a number', () => {
    expect(bookDraftProblem(draft({ status: 'quote' }), now)).toBe('quote')
    expect(bookDraftProblem(draft({ status: 'quote', quote: '  ' }), now)).toBe('quote')
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'q'.repeat(401) }), now)).toBe('quote')
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'q'.repeat(400) }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'Ein Satz.', quotePage: '299' }), now)).toBeNull()
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'Ein Satz.', quotePage: 'xx' }), now)).toBe('quote')
  })
})

describe('bookPayload', () => {
  it('carries only the fields of the status, with the kept cover and the trimmed words of the book', () => {
    const base = { title: 'Homo faber', author: 'Max Frisch', cover: 'books/x.jpg', isbn: '9783518368541', blurb: 'Ein Ingenieur.' }
    expect(bookPayload(draft({ page: '120', pageCount: '380', rating: 5, verdict: 'x', startsOn: '2026-11-01', quote: 'q', quotePage: '3' }), 'books/x.jpg')).toEqual({
      ...base,
      status: 'reading',
      progress_page: 120,
      page_count: 380,
      rating: null,
      verdict: null,
      starts_on: null,
      quote: null,
      quote_page: null,
    })
    expect(bookPayload(draft({ status: 'finished', rating: 4, verdict: ' Gut. ', page: '9' }), 'books/x.jpg')).toMatchObject({ status: 'finished', rating: 4, verdict: 'Gut.', progress_page: null, page_count: null })
    expect(bookPayload(draft({ status: 'finished', rating: 0 }), null)).toMatchObject({ rating: null, verdict: null, cover: null })
    expect(bookPayload(draft({ status: 'buddy', startsOn: '2026-11-01' }), null)).toMatchObject({ status: 'buddy', starts_on: '2026-11-01', quote: null })
    expect(bookPayload(draft({ status: 'buddy' }), null).starts_on).toBeNull()
    expect(bookPayload(draft({ status: 'quote', quote: ' Ein Satz. ', quotePage: '299' }), null)).toMatchObject({ status: 'quote', quote: 'Ein Satz.', quote_page: 299, page_count: null })
    expect(bookPayload(draft({ status: 'next' }), null)).toMatchObject({ status: 'next', progress_page: null, quote: null, rating: null })
  })

  it('leaves a total out when there is no page, and an empty author as none', () => {
    expect(bookPayload(draft({ pageCount: '380' }), null)).toMatchObject({ progress_page: null, page_count: null })
    expect(bookPayload(draft({ book: { title: ' Nur Titel ', author: '', source: null, isbn: null, blurb: null } }), null)).toMatchObject({ title: 'Nur Titel', author: null, isbn: null, blurb: null })
  })

  it('keeps the Klappentext to 2000 characters', () => {
    expect(bookPayload(draft({ book: { title: 'T', author: '', source: null, isbn: null, blurb: 'b'.repeat(2500) } }), null).blurb).toHaveLength(2000)
  })
})

describe('startsLabel', () => {
  const now = new Date(2026, 9, 15, 12)
  it('says today and tomorrow, then the date, with the year when it is another', () => {
    expect(startsLabel('2026-10-15', now)).toBe('heute')
    expect(startsLabel('2026-10-16', now)).toBe('morgen')
    expect(startsLabel('2026-11-01', now)).toBe('1. November')
    expect(startsLabel('2026-12-24', now)).toBe('24. Dezember')
    expect(startsLabel('2027-01-05', now)).toBe('5. Januar 2027')
    expect(startsLabel('2026-10-14', now)).toBe('14. Oktober')
  })
  it('is empty for what is no day', () => {
    expect(startsLabel('', now)).toBe('')
    expect(startsLabel('morgen', now)).toBe('')
    expect(startsLabel('2026-02-31', now)).toBe('')
  })
})

describe('the book posts’ refusals in German', () => {
  it('words each one the database raises', () => {
    expect(translateFeedError('feed_book_invalid')).toMatch(/Buch-Beitrag/)
    expect(translateFeedError('feed_book_progress_invalid')).toMatch(/Seitenzahlen/)
    expect(translateFeedError('feed_book_rating_invalid')).toMatch(/Sterne/)
    expect(translateFeedError('feed_book_date_invalid')).toMatch(/Starttag/)
    expect(translateFeedError('feed_book_quote_invalid')).toMatch(/Stelle/)
    expect(translateFeedError('feed_book_own')).toMatch(/eigenen Aufruf/)
  })
})
