/**
 * A book at a moment, the one thing the Feed's book posts and the chat's book cards share (docs/plans/groups.md, G7):
 * „Lese gerade“ (`reading`, with the page), „Gerade beendet“ (`finished`, stars and one line) or a passage (`quote`,
 * with its page) — in the Feed also „Lese ich als Nächstes“ (`next`) and „Wer liest mit?“ (`buddy`), which stay
 * Feed-only (D10). What is here is framework-free and has no Supabase call of its own: the type a card is drawn from,
 * the reads around it (the bar, the stars as text, the line of a chat list's preview), the draft in a composer with
 * its checks, and the payloads of `create_post` (`bookPayload`) and `send_book` (`messageBookPayload`). The Feed's
 * `data/feedBook.ts` re-exports it. Every rule is the database's (`feed_book_posts`, `message_book_valid`); this
 * file words nothing but the list preview (like `data/inbox.ts`); the card's sentences are `copy/feedBook.ts`.
 */

export const BOOK_STATUSES = ['reading', 'finished', 'next', 'buddy', 'quote'] as const
export type BookStatus = (typeof BOOK_STATUSES)[number]
export const isBookStatus = (value: unknown): value is BookStatus =>
  typeof value === 'string' && (BOOK_STATUSES as readonly string[]).includes(value)

/** The longest verdict (finished) and passage (quote), in characters. The database decides. */
export const BOOK_VERDICT_MAX = 140
export const BOOK_QUOTE_MAX = 400
/** The highest page number. */
export const BOOK_PAGE_MAX = 10000
/** The Klappentext is kept up to this long (the profile's books keep the same). */
export const BOOK_BLURB_MAX = 2000
/** A start day lies at most this many days ahead (and not before yesterday). */
export const BOOK_START_MAX_DAYS = 365
export const BOOK_STARS_MAX = 5

// --------------------------------------------------------------------- types

/** A book at a moment as a card draws it. `cover` is our copy's public URL. */
export type BookMoment = {
  status: BookStatus
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  progressPage: number | null
  pageCount: number | null
  rating: number | null
  verdict: string | null
  quote: string | null
  quotePage: number | null
}

// ------------------------------------------------------------------ the reads

/** How far through the book she is, 0–1; null without a page or without the total. */
export function bookProgress(book: Pick<BookMoment, 'progressPage' | 'pageCount'>): number | null {
  if (!book.progressPage || !book.pageCount) return null
  return Math.min(1, Math.max(0, book.progressPage / book.pageCount))
}

/** The stars as text, five of them: „★★★★☆“. */
export function starsText(rating: number | null): string {
  const n = Math.min(BOOK_STARS_MAX, Math.max(0, Math.round(rating ?? 0)))
  return '★'.repeat(n) + '☆'.repeat(BOOK_STARS_MAX - n)
}

/** The book as the profile's book sheet takes it (`BookSheet`): title, author, our cover, ISBN and Klappentext (a card has none). */
export const bookOfMoment = (book: Pick<BookMoment, 'title' | 'author' | 'cover' | 'isbn'>, blurb: string | null = null) => ({
  title: book.title,
  author: book.author,
  cover: book.cover,
  isbn: book.isbn,
  blurb,
})

// ----------------------------------------------------------------- the draft

/** The book she picked in the search: its cover's source (a URL at Apple or Open Library) until our server keeps it. */
export type BookDraftBook = { title: string; author: string; source: string | null; isbn: string | null; blurb: string | null }

/** The book post she is writing. Numbers are text while she types; `startsOn` is `YYYY-MM-DD` or empty. */
export type BookDraft = {
  status: BookStatus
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
  return n >= 1 && n <= BOOK_PAGE_MAX ? n : null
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
    if (draft.verdict.trim().length > BOOK_VERDICT_MAX) return 'rating'
    if (draft.rating < 0 || draft.rating > BOOK_STARS_MAX) return 'rating'
  }
  if (draft.status === 'buddy' && draft.startsOn) {
    const day = new Date(`${draft.startsOn}T12:00:00`)
    if (Number.isNaN(day.getTime())) return 'date'
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + BOOK_START_MAX_DAYS)
    if (draft.startsOn < dayText(yesterday) || draft.startsOn > dayText(last)) return 'date'
  }
  if (draft.status === 'quote') {
    const quote = draft.quote.trim()
    if (quote.length < 1 || quote.length > BOOK_QUOTE_MAX) return 'quote'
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
    blurb: book?.blurb ? book.blurb.trim().slice(0, BOOK_BLURB_MAX) : null,
    progress_page: status === 'reading' ? page : null,
    page_count: status === 'reading' && page !== null ? total : null,
    rating: status === 'finished' && draft.rating > 0 ? draft.rating : null,
    verdict: status === 'finished' ? draft.verdict.trim() || null : null,
    starts_on: status === 'buddy' ? draft.startsOn || null : null,
    quote: status === 'quote' ? draft.quote.trim() : null,
    quote_page: status === 'quote' ? pageNumber(draft.quotePage) : null,
  }
}


// ------------------------------------------------------------- in a chat message

/** What a chat message's card may be (D10): the Feed's „Lese ich als Nächstes“ and „Wer liest mit?“ stay in the Feed. */
export const MESSAGE_BOOK_STATUSES = ['reading', 'finished', 'quote'] as const
export type MessageBookStatus = (typeof MESSAGE_BOOK_STATUSES)[number]
export const isMessageBookStatus = (value: unknown): value is MessageBookStatus =>
  typeof value === 'string' && (MESSAGE_BOOK_STATUSES as readonly string[]).includes(value)

/** The card of a `book` message as the app holds it. `cover` is the path in the bucket `covers` (`coverPublicUrl` makes the URL). */
export type MessageBook = Omit<BookMoment, 'status' | 'cover'> & {
  status: MessageBookStatus
  cover: string | null
  /** A card in the group chat that points at a chapter of a buddy read (G11): the card reads „Kapitel 7“ and opens its thread. Absent otherwise. */
  chapterId?: string
}

/** `messages.book` as the database stores it (`message_book_valid`): no nulls, only what the status takes. */
export type MessageBookRow = {
  status?: unknown
  title?: unknown
  author?: unknown
  cover?: unknown
  isbn?: unknown
  progress_page?: unknown
  page_count?: unknown
  rating?: unknown
  verdict?: unknown
  quote?: unknown
  quote_page?: unknown
  chapter_id?: unknown
}

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null)

/** The card of a message row's `book`; null for none, or for a payload that is no card (an older or newer app's). */
export function toMessageBook(row: MessageBookRow | null | undefined): MessageBook | null {
  if (!row || typeof row !== 'object' || !isMessageBookStatus(row.status)) return null
  const title = text(row.title)
  if (title === null) return null
  return {
    status: row.status,
    title,
    author: text(row.author),
    cover: text(row.cover),
    isbn: text(row.isbn),
    progressPage: whole(row.progress_page),
    pageCount: whole(row.page_count),
    rating: whole(row.rating),
    verdict: text(row.verdict),
    quote: text(row.quote),
    quotePage: whole(row.quote_page),
    ...(typeof row.chapter_id === 'string' && row.chapter_id !== '' ? { chapterId: row.chapter_id } : {}),
  }
}

/** The payload of `send_book`'s `p_book`: only the fields of the status, the cover as the path our server kept for it. */
export function messageBookPayload(draft: BookDraft, cover: string | null) {
  const { status, title, author, cover: path, isbn, progress_page, page_count, rating, verdict, quote, quote_page } = bookPayload(draft, cover)
  return { status, title, author, cover: path, isbn, progress_page, page_count, rating, verdict, quote, quote_page } as MessageBookPayload
}

/** What `send_book` takes of a card: the keys of `message_book_valid`, `null` for what a status leaves out. */
export type MessageBookPayload = {
  status: MessageBookStatus
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  progress_page: number | null
  page_count: number | null
  rating: number | null
  verdict: string | null
  quote: string | null
  quote_page: number | null
}

/** The card as a payload again (an optimistic bubble draws it; the stored row takes its place). */
export const messageBookOf = (payload: MessageBookPayload): MessageBook => ({
  status: payload.status,
  title: payload.title,
  author: payload.author,
  cover: payload.cover,
  isbn: payload.isbn,
  progressPage: payload.progress_page,
  pageCount: payload.page_count,
  rating: payload.rating,
  verdict: payload.verdict,
  quote: payload.quote,
  quotePage: payload.quote_page,
})

/** What a card reads as in the chat list and in the quote of an answer, before a name is put in front. */
export const BOOK_PREVIEW = { reading: 'Lesestand', finished: 'Beendet', quote: 'Stelle' } as const satisfies Record<MessageBookStatus, string>

/**
 * One line for a card: „Lesestand: Middlemarch, S. 120“, „Beendet: Middlemarch ★★★★☆“, „Stelle: Middlemarch“. In a group
 * the sender's first name goes in front (`name`): „Mira: Lesestand: Middlemarch, S. 120“. A card the app cannot read
 * (`null`) is just „Lesestand“.
 */
export function bookPreview(book: Pick<MessageBook, 'status' | 'title' | 'progressPage' | 'rating'> | null, name: string | null = null): string {
  const line = !book
    ? BOOK_PREVIEW.reading
    : book.status === 'reading'
      ? `${BOOK_PREVIEW.reading}: ${book.title}${book.progressPage ? `, S. ${book.progressPage}` : ''}`
      : book.status === 'finished'
        ? `${BOOK_PREVIEW.finished}: ${book.title}${book.rating ? ` ${starsText(book.rating)}` : ''}`
        : `${BOOK_PREVIEW.quote}: ${book.title}`
  return name ? `${name}: ${line}` : line
}

/** The refusal the checks above find in a card she is about to send (the draft's status must be a card's, too). */
export function messageBookProblem(draft: BookDraft): BookDraftProblem | null {
  if (!isMessageBookStatus(draft.status)) return 'book'
  return bookDraftProblem(draft)
}
