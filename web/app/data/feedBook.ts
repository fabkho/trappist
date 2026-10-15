import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarPublicUrl, coverPublicUrl } from './profile'

/**
 * The Feed's book posts (r10-feed-book): one book from the search with a status — „Lese gerade“ (`reading`, with the
 * page), „Gerade beendet“ (`finished`, stars and one line), „Lese ich als Nächstes“ (`next`), „Wer liest mit?“ (`buddy`,
 * the day it starts, members join) or a passage (`quote`, with its page) — as the database sends it (`feed_book`), the
 * pure rules around it (the draft in the composer and its checks, the payload `create_post` takes, the bar, the shelf
 * hint) and the join of a buddy read. Framework-free like `data/feed.ts`, which re-exports it. Every rule is the
 * database's; this file words nothing (the sentences are `copy/feedBook.ts` and `FEED_ERRORS`).
 */

// -------------------------------------------------------------------- limits

export const FEED_BOOK_STATUSES = ['reading', 'finished', 'next', 'buddy', 'quote'] as const
export type FeedBookStatus = (typeof FEED_BOOK_STATUSES)[number]
export const isFeedBookStatus = (value: unknown): value is FeedBookStatus =>
  typeof value === 'string' && (FEED_BOOK_STATUSES as readonly string[]).includes(value)

/** The longest verdict (finished) and passage (quote), in characters. The database decides. */
export const FEED_BOOK_VERDICT_MAX = 140
export const FEED_BOOK_QUOTE_MAX = 400
/** The highest page number. */
export const FEED_BOOK_PAGE_MAX = 10000
/** The Klappentext is kept up to this long (the profile's books keep the same). */
export const FEED_BOOK_BLURB_MAX = 2000
/** A start day lies at most this many days ahead (and not before yesterday). */
export const FEED_BOOK_START_MAX_DAYS = 365
export const FEED_BOOK_STARS_MAX = 5

// --------------------------------------------------------------------- types

/** Someone who joined a buddy read. */
export type FeedBookJoiner = { memberId: string; name: string; avatarUrl: string | null; joinedAt?: string }

/** A book post as one member sees it. `cover` is our copy's public URL. */
export type FeedBook = {
  status: FeedBookStatus
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  blurb: string | null
  progressPage: number | null
  pageCount: number | null
  rating: number | null
  verdict: string | null
  /** `YYYY-MM-DD`, a buddy read only. */
  startsOn: string | null
  quote: string | null
  quotePage: number | null
  /** She joined (a buddy read). */
  joined: boolean
  /** How many she may see joined. */
  joinCount: number
  /** The first three, for the faces. */
  joiners: FeedBookJoiner[]
}

export type FeedBookJoinerRow = { id: string; name: string | null; avatar_path: string | null; updated_at: string | null; joined_at?: string }

export type FeedBookRow = {
  status: string
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  blurb: string | null
  progress_page: number | null
  page_count: number | null
  rating: number | null
  verdict: string | null
  starts_on: string | null
  quote: string | null
  quote_page: number | null
  joined: boolean
  join_count: number
  joiners: FeedBookJoinerRow[] | null
}

// ------------------------------------------------------------------- mapping

export function toFeedBookJoiners(client: SupabaseClient, rows: FeedBookJoinerRow[] | null | undefined): FeedBookJoiner[] {
  return (rows ?? []).map((r) => ({
    memberId: r.id,
    name: r.name ?? '',
    avatarUrl: r.avatar_path && r.updated_at ? avatarPublicUrl(client, r.avatar_path, r.updated_at) : null,
    ...(r.joined_at ? { joinedAt: r.joined_at } : {}),
  }))
}

/** The book of a post row (`feed_post`'s `book`) as the app's; null for another kind of post. */
export function toFeedBook(client: SupabaseClient, row: FeedBookRow | null | undefined): FeedBook | null {
  if (!row || !isFeedBookStatus(row.status)) return null
  return {
    status: row.status,
    title: row.title,
    author: row.author,
    cover: row.cover ? coverPublicUrl(client, row.cover) : null,
    isbn: row.isbn,
    blurb: row.blurb,
    progressPage: row.progress_page,
    pageCount: row.page_count,
    rating: row.rating,
    verdict: row.verdict,
    startsOn: row.starts_on,
    quote: row.quote,
    quotePage: row.quote_page,
    joined: row.joined === true,
    joinCount: row.join_count ?? 0,
    joiners: toFeedBookJoiners(client, row.joiners),
  }
}

/** The book as the profile's book sheet takes it (`BookSheet`): title, author, our cover, ISBN and Klappentext. */
export const bookOfPost = (book: FeedBook) => ({
  title: book.title,
  author: book.author,
  cover: book.cover,
  isbn: book.isbn,
  blurb: book.blurb,
})

// ------------------------------------------------------------------ the reads

/** How far through the book she is, 0–1; null without a page or without the total. */
export function bookProgress(book: Pick<FeedBook, 'progressPage' | 'pageCount'>): number | null {
  if (!book.progressPage || !book.pageCount) return null
  return Math.min(1, Math.max(0, book.progressPage / book.pageCount))
}

/** The stars as text, five of them: „★★★★☆“. */
export function starsText(rating: number | null): string {
  const n = Math.min(FEED_BOOK_STARS_MAX, Math.max(0, Math.round(rating ?? 0)))
  return '★'.repeat(n) + '☆'.repeat(FEED_BOOK_STARS_MAX - n)
}

/** The first names for the line under the faces, at most two, then how many more: „Lena, Sofia und 3 weitere sind dabei“. */
export function joinerNames(book: Pick<FeedBook, 'joiners' | 'joinCount'>, meId: string | null, me: string): { names: string[]; more: number } {
  const names = book.joiners.slice(0, 2).map((j) => (j.memberId === meId ? me : (j.name.trim().split(/\s+/)[0] ?? '')))
  return { names, more: Math.max(0, book.joinCount - names.length) }
}

// ----------------------------------------------------------------- the shelf

/** The title as the shelves compare it: case, accents, ß, punctuation and spacing folded. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

type ShelfBook = { title: string; author: string | null }
export type Shelves = { sub: readonly ShelfBook[]; top: readonly ShelfBook[] }

/**
 * Whether a book of a post is on the viewer's own shelf, for the quiet hint under it: her SuB first („Steht auch auf
 * deinem SuB“), then her Lieblingsbücher; never „Nicht meins“. The same title, and the same author when both name one.
 * Local to her phone: nothing about her shelf goes anywhere.
 */
export function shelfHint(book: ShelfBook, shelves: Shelves): 'sub' | 'top' | null {
  const title = fold(book.title)
  if (!title) return null
  const author = book.author ? fold(book.author) : ''
  const same = (b: ShelfBook) => {
    if (fold(b.title) !== title) return false
    const other = b.author ? fold(b.author) : ''
    return !author || !other || author === other || author.split(' ').sort().join(' ') === other.split(' ').sort().join(' ')
  }
  if (shelves.sub.some(same)) return 'sub'
  if (shelves.top.some(same)) return 'top'
  return null
}

// ----------------------------------------------------------------- the draft

/** The book she picked in the search: its cover's source (a URL at Apple or Open Library) until our server keeps it. */
export type BookDraftBook = { title: string; author: string; source: string | null; isbn: string | null; blurb: string | null }

/** The book post she is writing. Numbers are text while she types; `startsOn` is `YYYY-MM-DD` or empty. */
export type BookDraft = {
  status: FeedBookStatus
  book: BookDraftBook | null
  page: string
  pageCount: string
  rating: number
  verdict: string
  startsOn: string
  quote: string
  quotePage: string
}

export const newBookDraft = (): BookDraft => ({
  status: 'reading',
  book: null,
  page: '',
  pageCount: '',
  rating: 0,
  verdict: '',
  startsOn: '',
  quote: '',
  quotePage: '',
})

const pad = (n: number) => String(n).padStart(2, '0')
const dayText = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

/** A page number typed: digits only, 1–10000; null for nothing or anything else. */
export function pageNumber(text: string): number | null {
  const t = text.trim()
  if (!/^[0-9]{1,5}$/.test(t)) return null
  const n = Number(t)
  return n >= 1 && n <= FEED_BOOK_PAGE_MAX ? n : null
}

/** Which part of the draft is wrong, or null. The database decides again; this keeps the obvious from a round trip. */
export type BookDraftProblem = 'book' | 'progress' | 'rating' | 'date' | 'quote'

export function bookDraftProblem(draft: BookDraft, now: Date = new Date()): BookDraftProblem | null {
  if (!draft.book || draft.book.title.trim().length < 1 || draft.book.title.trim().length > 200) return 'book'
  if (draft.status === 'reading') {
    const page = draft.page.trim()
    const total = draft.pageCount.trim()
    if (page !== '' && pageNumber(page) === null) return 'progress'
    if (total !== '' && (page === '' || pageNumber(total) === null)) return 'progress'
    if (page !== '' && total !== '' && pageNumber(page)! > pageNumber(total)!) return 'progress'
  }
  if (draft.status === 'finished') {
    if (draft.verdict.trim().length > FEED_BOOK_VERDICT_MAX) return 'rating'
    if (draft.rating < 0 || draft.rating > FEED_BOOK_STARS_MAX) return 'rating'
  }
  if (draft.status === 'buddy' && draft.startsOn) {
    const day = new Date(`${draft.startsOn}T12:00:00`)
    if (Number.isNaN(day.getTime())) return 'date'
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + FEED_BOOK_START_MAX_DAYS)
    if (draft.startsOn < dayText(yesterday) || draft.startsOn > dayText(last)) return 'date'
  }
  if (draft.status === 'quote') {
    const quote = draft.quote.trim()
    if (quote.length < 1 || quote.length > FEED_BOOK_QUOTE_MAX) return 'quote'
    if (draft.quotePage.trim() !== '' && pageNumber(draft.quotePage) === null) return 'quote'
  }
  return null
}

/** The payload of `create_post`'s `p_book`: only the fields of the status, the cover as the path our server kept for it. */
export function bookPayload(draft: BookDraft, cover: string | null) {
  const book = draft.book
  const page = pageNumber(draft.page)
  const total = pageNumber(draft.pageCount)
  const status = draft.status
  return {
    status,
    title: (book?.title ?? '').trim(),
    author: book?.author.trim() || null,
    cover,
    isbn: book?.isbn ?? null,
    blurb: book?.blurb ? book.blurb.trim().slice(0, FEED_BOOK_BLURB_MAX) : null,
    progress_page: status === 'reading' ? page : null,
    page_count: status === 'reading' && page !== null ? total : null,
    rating: status === 'finished' && draft.rating > 0 ? draft.rating : null,
    verdict: status === 'finished' ? draft.verdict.trim() || null : null,
    starts_on: status === 'buddy' ? draft.startsOn || null : null,
    quote: status === 'quote' ? draft.quote.trim() : null,
    quote_page: status === 'quote' ? pageNumber(draft.quotePage) : null,
  }
}
