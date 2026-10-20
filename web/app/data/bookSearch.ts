import type { SupabaseClient } from '@supabase/supabase-js'
import { imageType } from './chat'
import { createPreviewLoader, readPreviewBatch, type PreviewStore } from './previewImages'

/**
 * The book search behind every book list of the profile (Lieblingsbücher, Nicht meins,
 * SuB-Leichen; `components/wizard/BookSearchPalette.vue`). The phone asks only
 * our Edge Function `books`, which asks Apple Books and Open Library from our
 * server (supabase/functions/books, the approach from Libellus) and streams
 * their covers through itself: nobody else learns what she types or sees.
 *
 * A suggestion fills the fields: what is saved is the title and author as they
 * then stand, exactly like typed ones. Its `cover` (a URL at Apple or Open
 * Library) is not shown from there once the book is saved: the row carries it
 * as `BookInput.coverSource`, and `setBooks` has our server keep a copy with the
 * book (profile.ts). `cover()` below is only the preview in the suggestion list.
 */

/** One suggestion: what the function answers (supabase/functions/books/catalog.ts, BookHit). */
export type BookSuggestion = {
  title: string
  author: string
  year: number | null
  cover: string | null
  /** ISBN-13/-10 (digits) when Open Library names one; null otherwise. */
  isbn: string | null
  /** The Klappentext (plain text) when Apple has one; null otherwise. */
  blurb: string | null
}

/** Below this many characters nothing is asked. */
export const BOOK_SEARCH_MIN = 2
/** How long typing has to pause before a search goes out (Libellus' SEARCH_DEBOUNCE_MS; one request per pause). */
export const BOOK_SEARCH_DEBOUNCE_MS = 220
/** The list never shows more. */
export const BOOK_SEARCH_MAX = 8

/** The query as it is sent and remembered: trimmed, spaces folded. Null when too short. */
export function bookQuery(text: string): string | null {
  const q = text.replace(/\s+/g, ' ').trim()
  return q.length >= BOOK_SEARCH_MIN ? q : null
}

function abortError(): Error {
  const error = new Error('The search was replaced by a newer one')
  error.name = 'AbortError'
  return error
}

/** True for the rejection a superseded search ends in. */
export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

/** Only well-formed suggestions get through; anything else is dropped, not shown half. */
export function readSuggestions(data: unknown): BookSuggestion[] {
  const items = (data as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items
    .flatMap((item) => {
      const it = item as Partial<BookSuggestion>
      if (typeof it?.title !== 'string' || !it.title.trim()) return []
      return [
        {
          title: it.title.trim(),
          author: typeof it.author === 'string' ? it.author.trim() : '',
          year: typeof it.year === 'number' && Number.isInteger(it.year) ? it.year : null,
          cover: typeof it.cover === 'string' && it.cover ? it.cover : null,
          isbn: typeof it.isbn === 'string' && /^([0-9]{13}|[0-9]{9}[0-9Xx])$/.test(it.isbn) ? it.isbn : null,
          blurb: typeof it.blurb === 'string' && it.blurb.trim() ? it.blurb.trim().slice(0, 2000) : null,
        },
      ]
    })
    .slice(0, BOOK_SEARCH_MAX)
}

/** What identifies a suggestion in a list: the title and author as shown, case and spacing aside. */
export function suggestionKey(book: Pick<BookSuggestion, 'title' | 'author'>): string {
  const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()
  return `${fold(book.title)}|${fold(book.author)}`
}

/**
 * The list when the function's full answer has come in after its first one (Apple alone, shown at once;
 * supabase/functions/books streams both). Rows must not move under her finger: while she has not touched
 * the list (a press on it, a scroll, an arrow key) the full answer takes the place of the first, in its
 * order; once she has, the rows she sees stay exactly where they are and only the ones she has not seen
 * are added at the far end. An answer without rows never empties a list that is showing some.
 */
export function mergeLate(shown: readonly BookSuggestion[], full: readonly BookSuggestion[], touched: boolean): BookSuggestion[] {
  if (!full.length) return [...shown]
  if (!touched) {
    const same = full.length === shown.length && full.every((book, n) => suggestionKey(book) === suggestionKey(shown[n]!))
    return same ? [...shown] : [...full]
  }
  const seen = new Set(shown.map(suggestionKey))
  return [...shown, ...full.filter((book) => !seen.has(suggestionKey(book)))].slice(0, BOOK_SEARCH_MAX)
}

/**
 * The events of a `text/event-stream` as they arrive: calls `onEvent` with each `data:` line's JSON, in order.
 * Rejects with what the reader rejects with (an abort).
 */
async function readEvents(response: Response, onEvent: (event: unknown) => void): Promise<void> {
  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const flush = (block: string) => {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
    if (!data) return
    try {
      onEvent(JSON.parse(data))
    } catch {
      // A broken event is dropped; the next one may be fine.
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let end = buffer.indexOf('\n\n')
    while (end >= 0) {
      flush(buffer.slice(0, end))
      buffer = buffer.slice(end + 2)
      end = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim()) flush(buffer)
}

export type BookSearch = {
  /**
   * The suggestions for what she typed, best first. Any failure (offline, the
   * function, the sources) is an empty list: the field works without them.
   * `onFirst` gets the list Apple's answer alone makes, about half a second in, while Open Library
   * is still asked; the returned list is the full one (`mergeLate` puts it in its place).
   * Rejects with an AbortError when `signal` aborts.
   */
  search: (text: string, signal?: AbortSignal, onFirst?: (first: BookSuggestion[]) => void) => Promise<BookSuggestion[]>
  /** A cover as an object URL, through the function; null when there is none. Remembered for the session. */
  cover: (url: string) => Promise<string | null>
  /**
   * The object URL of a cover `cover()` has already loaded, or null (not asked, still loading, none): what a
   * list shows at once for a book just picked, until our server's copy is known.
   */
  coverNow: (url: string) => string | null
}

/** One cover through the function's single-cover GET: what an older function version answers (no batch yet). */
async function singleCover(client: SupabaseClient, url: string): Promise<Blob | null> {
  const { data, error } = await client.functions.invoke<Blob>(`books?cover=${encodeURIComponent(url)}`, { method: 'GET' })
  if (error || !(data instanceof Blob) || data.size === 0) return null
  const head = new Uint8Array(await data.slice(0, 12).arrayBuffer())
  const type = imageType(head)
  return type.startsWith('image/') ? new Blob([data], { type }) : null
}

/**
 * `store` keeps covers between sessions (previewImages.ts); without one they are kept for this session only.
 * The covers of one moment go to the function as one call (`{covers: [...]}`, web/AGENTS.md, "Edge Function calls").
 */
export function createBookSearch(client: SupabaseClient, store?: PreviewStore): BookSearch {
  const answers = new Map<string, BookSuggestion[]>()
  const previews = createPreviewLoader({
    store,
    async fetchBatch(urls) {
      const { data, error } = await client.functions.invoke('books', { body: { covers: urls } })
      if (error) return urls.map(() => null)
      const blobs = readPreviewBatch(data, 'covers', urls.length)
      // No batch answer: a function version from before it. One by one, as it always was.
      return blobs ?? Promise.all(urls.map((url) => singleCover(client, url).catch(() => null)))
    },
  })

  return {
    async search(text, signal, onFirst) {
      const q = bookQuery(text)
      if (!q) return []
      const key = q.toLowerCase()
      const remembered = answers.get(key)
      if (remembered) return remembered
      const { data, error } = await client.functions.invoke('books', { body: { q, stream: true }, signal })
      if (signal?.aborted) throw abortError()
      if (error) return []
      let found: BookSuggestion[]
      if (data instanceof Response) {
        // The stream: Apple's list first (`partial`), the full one last.
        let first: BookSuggestion[] = []
        let full: BookSuggestion[] | null = null
        try {
          await readEvents(data, (event) => {
            const list = readSuggestions(event)
            if ((event as { partial?: unknown } | null)?.partial === true) {
              first = list
              if (list.length && !signal?.aborted) onFirst?.(list)
            } else {
              full = list
            }
          })
        } catch {
          if (signal?.aborted) throw abortError()
          if (!first.length) return []
        }
        if (signal?.aborted) throw abortError()
        // A stream that ends without a full answer, or with an empty one, leaves her with the first list;
        // it is not remembered (a source may have failed).
        const complete = full as BookSuggestion[] | null
        found = complete && complete.length ? complete : first
        if (answers.size > 100) answers.clear()
        if (complete && complete.length) answers.set(key, found)
        return found
      }
      found = readSuggestions(data)
      // An empty answer may be a source that failed: asked again next time.
      if (answers.size > 100) answers.clear()
      if (found.length) answers.set(key, found)
      return found
    },

    cover: (url) => previews.load(url),

    coverNow: (url) => previews.now(url),
  }
}
