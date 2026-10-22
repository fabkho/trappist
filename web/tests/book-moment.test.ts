import { describe, expect, it } from 'vitest'
import {
  BOOK_STATUSES,
  MESSAGE_BOOK_STATUSES,
  bookDraftProblem,
  bookPayload,
  bookPreview,
  bookProgress,
  messageBookOf,
  messageBookPayload,
  messageBookProblem,
  newBookDraft,
  pageNumber,
  starsText,
  toMessageBook,
  type BookDraft,
} from '../app/data/bookMoment'
import * as feedBook from '../app/data/feedBook'
import * as feed from '../app/data/feed'
import { messagePreview } from '../app/data/inbox'
import { toMessage, type MessageRow } from '../app/data/chat'

// The book at a moment (G7): the pure part the Feed's book posts and the chat's book cards share — the draft and its
// checks, the two payloads, the card of a message row, the line of a chat list. No stack, no Nuxt.

const draft = (over: Partial<BookDraft> = {}): BookDraft => ({
  ...newBookDraft(),
  book: { title: 'Middlemarch', author: 'George Eliot', source: 'https://covers.example/m.jpg', isbn: '9783596904323', blurb: 'Eine Stadt.' },
  ...over,
})

describe('the Feed keeps what it had', () => {
  it('re-exports the shared names under its own', () => {
    expect(feedBook.bookPayload).toBe(bookPayload)
    expect(feedBook.bookProgress).toBe(bookProgress)
    expect(feed.starsText).toBe(starsText)
    expect(feed.newBookDraft).toBe(newBookDraft)
    expect(feedBook.FEED_BOOK_STATUSES).toBe(BOOK_STATUSES)
    expect(feedBook.FEED_BOOK_VERDICT_MAX).toBe(140)
    expect(feedBook.FEED_BOOK_QUOTE_MAX).toBe(400)
  })

  it('a message card has three of the five statuses (D10)', () => {
    expect(MESSAGE_BOOK_STATUSES).toEqual(['reading', 'finished', 'quote'])
    expect(BOOK_STATUSES).toEqual(['reading', 'finished', 'next', 'buddy', 'quote'])
  })
})

describe('the reads', () => {
  it('the bar needs both numbers and stays within 0–1', () => {
    expect(bookProgress({ progressPage: 120, pageCount: 380 })).toBeCloseTo(0.3158, 3)
    expect(bookProgress({ progressPage: 120, pageCount: null })).toBeNull()
    expect(bookProgress({ progressPage: null, pageCount: 380 })).toBeNull()
    expect(bookProgress({ progressPage: 900, pageCount: 380 })).toBe(1)
  })

  it('the stars are five characters', () => {
    expect(starsText(4)).toBe('★★★★☆')
    expect(starsText(null)).toBe('☆☆☆☆☆')
    expect(starsText(9)).toBe('★★★★★')
  })

  it('a page is digits, 1–10000', () => {
    expect(pageNumber(' 120 ')).toBe(120)
    expect(pageNumber('0')).toBeNull()
    expect(pageNumber('10001')).toBeNull()
    expect(pageNumber('12a')).toBeNull()
    expect(pageNumber('')).toBeNull()
  })
})

describe('the draft and its checks', () => {
  it('wants a book first', () => {
    expect(bookDraftProblem(newBookDraft())).toBe('book')
    expect(bookDraftProblem(draft())).toBeNull()
  })

  it('reading: a page, of how many, never past the end, a total needs a page', () => {
    expect(bookDraftProblem(draft({ page: '120', pageCount: '380' }))).toBeNull()
    expect(bookDraftProblem(draft({ page: '400', pageCount: '380' }))).toBe('progress')
    expect(bookDraftProblem(draft({ page: '', pageCount: '380' }))).toBe('progress')
    expect(bookDraftProblem(draft({ page: 'x' }))).toBe('progress')
  })

  it('finished: a verdict of 140 at most', () => {
    expect(bookDraftProblem(draft({ status: 'finished', rating: 4, verdict: 'x'.repeat(140) }))).toBeNull()
    expect(bookDraftProblem(draft({ status: 'finished', verdict: 'x'.repeat(141) }))).toBe('rating')
  })

  it('quote: the passage, 400 at most, and a page only as a number', () => {
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'Ein Satz.', quotePage: '12' }))).toBeNull()
    expect(bookDraftProblem(draft({ status: 'quote', quote: '' }))).toBe('quote')
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'x'.repeat(401) }))).toBe('quote')
    expect(bookDraftProblem(draft({ status: 'quote', quote: 'Ein Satz.', quotePage: 'zwölf' }))).toBe('quote')
  })

  it('a chat message refuses the two statuses the Feed alone has', () => {
    expect(messageBookProblem(draft({ status: 'next' }))).toBe('book')
    expect(messageBookProblem(draft({ status: 'buddy', startsOn: '' }))).toBe('book')
    expect(messageBookProblem(draft({ status: 'reading', page: '5' }))).toBeNull()
    expect(messageBookProblem(draft({ status: 'quote', quote: '' }))).toBe('quote')
  })
})

describe('the payloads', () => {
  it('the Feed\'s carries the Klappentext and the start day, the chat\'s does not', () => {
    const feedPayload = bookPayload(draft({ page: '120', pageCount: '380' }), 'books/0123456789abcdef0123456789abcdef.jpg')
    expect(feedPayload).toHaveProperty('blurb', 'Eine Stadt.')
    expect(feedPayload).toHaveProperty('starts_on', null)

    const payload = messageBookPayload(draft({ page: '120', pageCount: '380' }), 'books/0123456789abcdef0123456789abcdef.jpg')
    expect(payload).toEqual({
      status: 'reading',
      title: 'Middlemarch',
      author: 'George Eliot',
      cover: 'books/0123456789abcdef0123456789abcdef.jpg',
      isbn: '9783596904323',
      progress_page: 120,
      page_count: 380,
      rating: null,
      verdict: null,
      quote: null,
      quote_page: null,
    })
  })

  it('only the fields of the status go', () => {
    const finished = messageBookPayload(draft({ status: 'finished', rating: 4, verdict: ' Klüger als ihr Ruf. ', page: '99', quote: 'x' }), null)
    expect(finished).toMatchObject({ status: 'finished', rating: 4, verdict: 'Klüger als ihr Ruf.', progress_page: null, quote: null, cover: null })
    const quote = messageBookPayload(draft({ status: 'quote', quote: ' Ein Satz. ', quotePage: '12', rating: 5 }), null)
    expect(quote).toMatchObject({ status: 'quote', quote: 'Ein Satz.', quote_page: 12, rating: null, verdict: null })
  })
})

describe('the card of a message row', () => {
  const row: MessageRow = {
    id: 'm',
    conversation_id: 'c',
    sender_id: 's',
    kind: 'book',
    body: 'Das zieht sich.',
    client_id: 'k',
    created_at: 't',
    read_at: null,
    book: { status: 'reading', title: 'Middlemarch', author: 'George Eliot', cover: 'books/0123456789abcdef0123456789abcdef.jpg', progress_page: 120, page_count: 380 },
  }

  it('maps the payload to camelCase, nothing missing is invented', () => {
    expect(toMessage(row).book).toEqual({
      status: 'reading',
      title: 'Middlemarch',
      author: 'George Eliot',
      cover: 'books/0123456789abcdef0123456789abcdef.jpg',
      isbn: null,
      progressPage: 120,
      pageCount: 380,
      rating: null,
      verdict: null,
      quote: null,
      quotePage: null,
    })
    expect(toMessage(row).body).toBe('Das zieht sich.')
  })

  it('a message of another kind has no card, even with a stray payload', () => {
    expect(toMessage({ ...row, kind: 'text' }).book).toBeNull()
  })

  it('a payload that is no card (an older or newer app\'s) is none', () => {
    expect(toMessageBook(null)).toBeNull()
    expect(toMessageBook({ status: 'next', title: 'X' })).toBeNull()
    expect(toMessageBook({ status: 'reading' })).toBeNull()
    expect(toMessageBook({ status: 'reading', title: '' })).toBeNull()
    expect(toMessageBook({ status: 'reading', title: 'X', progress_page: '12' })?.progressPage).toBeNull()
  })

  it('goes back and forth between the payload and the card', () => {
    const payload = messageBookPayload(draft({ status: 'finished', rating: 3 }), null)
    expect(messageBookOf(payload)).toMatchObject({ status: 'finished', title: 'Middlemarch', rating: 3, cover: null })
  })
})

describe('the line of a chat list and of a quote', () => {
  it('reads „Lesestand: Middlemarch, S. 120“, „Beendet: … ★★★★☆“, „Stelle: …“', () => {
    expect(bookPreview({ status: 'reading', title: 'Middlemarch', progressPage: 120, rating: null })).toBe('Lesestand: Middlemarch, S. 120')
    expect(bookPreview({ status: 'reading', title: 'Middlemarch', progressPage: null, rating: null })).toBe('Lesestand: Middlemarch')
    expect(bookPreview({ status: 'finished', title: 'Middlemarch', progressPage: null, rating: 4 })).toBe('Beendet: Middlemarch ★★★★☆')
    expect(bookPreview({ status: 'finished', title: 'Middlemarch', progressPage: null, rating: null })).toBe('Beendet: Middlemarch')
    expect(bookPreview({ status: 'quote', title: 'Middlemarch', progressPage: null, rating: null })).toBe('Stelle: Middlemarch')
  })

  it('in a group the first name goes in front', () => {
    expect(bookPreview({ status: 'reading', title: 'Verity', progressPage: 212, rating: null }, 'Mira')).toBe('Mira: Lesestand: Verity, S. 212')
  })

  it('a card the app cannot read is just „Lesestand“', () => {
    expect(bookPreview(null)).toBe('Lesestand')
  })

  it('the chat list takes it for a message of kind book', () => {
    const book = toMessageBook({ status: 'finished', title: 'Emma', rating: 5 })
    expect(messagePreview('book', '', null, book)).toBe('Beendet: Emma ★★★★★')
    expect(messagePreview('book', null)).toBe('Lesestand')
    expect(messagePreview('text', ' Hallo  du ', null, book)).toBe('Hallo du')
  })
})
