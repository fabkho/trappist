import type { SupabaseClient } from '@supabase/supabase-js'
import { imageType } from './chat'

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
export type BookSuggestion = { title: string; author: string; year: number | null; cover: string | null }

/** Below this many characters nothing is asked. */
export const BOOK_SEARCH_MIN = 2
/** How long typing has to pause before a search goes out (Libellus waits 220 ms; one request per pause here). */
export const BOOK_SEARCH_DEBOUNCE_MS = 300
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
function readSuggestions(data: unknown): BookSuggestion[] {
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
        },
      ]
    })
    .slice(0, BOOK_SEARCH_MAX)
}

export type BookSearch = {
  /**
   * The suggestions for what she typed, best first. Any failure (offline, the
   * function, the sources) is an empty list: the field works without them.
   * Rejects with an AbortError when `signal` aborts.
   */
  search: (text: string, signal?: AbortSignal) => Promise<BookSuggestion[]>
  /** A cover as an object URL, through the function; null when there is none. Remembered for the session. */
  cover: (url: string) => Promise<string | null>
  /**
   * The object URL of a cover `cover()` has already loaded, or null (not asked, still loading, none): what a
   * list shows at once for a book just picked, until our server's copy is known.
   */
  coverNow: (url: string) => string | null
}

export function createBookSearch(client: SupabaseClient): BookSearch {
  const answers = new Map<string, BookSuggestion[]>()
  const covers = new Map<string, Promise<string | null>>()
  const loadedCovers = new Map<string, string>()

  return {
    async search(text, signal) {
      const q = bookQuery(text)
      if (!q) return []
      const key = q.toLowerCase()
      const remembered = answers.get(key)
      if (remembered) return remembered
      const { data, error } = await client.functions.invoke('books', { body: { q }, signal })
      if (signal?.aborted) throw abortError()
      if (error) return []
      const found = readSuggestions(data)
      // An empty answer may be a source that failed: asked again next time.
      if (answers.size > 100) answers.clear()
      if (found.length) answers.set(key, found)
      return found
    },

    cover(url) {
      const remembered = covers.get(url)
      if (remembered) return remembered
      const loading = (async () => {
        const { data, error } = await client.functions.invoke<Blob>(`books?cover=${encodeURIComponent(url)}`, {
          method: 'GET',
        })
        if (error || !(data instanceof Blob) || data.size === 0) return null
        const head = new Uint8Array(await data.slice(0, 12).arrayBuffer())
        const type = imageType(head)
        if (!type.startsWith('image/')) return null
        return URL.createObjectURL(new Blob([data], { type }))
      })().catch(() => null)
      covers.set(url, loading)
      // A failed cover may load next time.
      void loading.then((got) => {
        if (got === null) covers.delete(url)
        else loadedCovers.set(url, got)
      })
      return loading
    },

    coverNow(url) {
      return loadedCovers.get(url) ?? null
    },
  }
}
