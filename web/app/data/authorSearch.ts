import type { SupabaseClient } from '@supabase/supabase-js'
import { bookQuery, isAbort } from './bookSearch'

/**
 * The search behind „Auto-Buy-Autor:innen“ (`components/wizard/AuthorSearchPalette.vue`), as the book search is
 * behind the book lists (`bookSearch.ts`): the phone asks only our Edge Function `books` (mode `author`,
 * supabase/functions/books), which asks Open Library's author search from our server, so nobody else learns what
 * she types. A suggestion fills the row with the author as Open Library has her: the name, her key (`OL…A`) and her
 * best-known work, which tells two authors of one name apart.
 */

/** One suggestion: what the function answers (supabase/functions/books, mode `author`). */
export type AuthorSuggestion = {
  /** Open Library's author key, `OL7825177A`. */
  key: string
  name: string
  /** The best-known work, null when Open Library names none. */
  topWork: string | null
  /** How many works Open Library has of her. */
  works: number | null
}

/** The list never shows more. */
export const AUTHOR_SEARCH_MAX = 8

/** Open Library's author keys. */
export const OL_AUTHOR_KEY = /^OL\d{1,12}A$/

/** Only well-formed suggestions get through; anything else is dropped, not shown half. */
export function readAuthorSuggestions(data: unknown): AuthorSuggestion[] {
  const items = (data as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items
    .flatMap((item) => {
      const it = item as { key?: unknown; name?: unknown; top_work?: unknown; works?: unknown } | null
      if (typeof it?.name !== 'string' || !it.name.trim()) return []
      if (typeof it.key !== 'string' || !OL_AUTHOR_KEY.test(it.key)) return []
      return [
        {
          key: it.key,
          name: it.name.trim(),
          topWork: typeof it.top_work === 'string' && it.top_work.trim() ? it.top_work.trim() : null,
          works: typeof it.works === 'number' && Number.isInteger(it.works) && it.works >= 0 ? it.works : null,
        } satisfies AuthorSuggestion,
      ]
    })
    .slice(0, AUTHOR_SEARCH_MAX)
}

/** What identifies a suggestion in a list: her Open Library key. */
export const authorSuggestionKey = (s: Pick<AuthorSuggestion, 'key'>) => s.key

export type AuthorSearch = {
  /**
   * The suggestions for what she typed, best first. Any failure (offline, the function, Open Library) is an empty
   * list: the field works without them. Rejects with an AbortError when `signal` aborts.
   */
  search: (text: string, signal?: AbortSignal) => Promise<AuthorSuggestion[]>
}

export function createAuthorSearch(client: SupabaseClient): AuthorSearch {
  const answers = new Map<string, AuthorSuggestion[]>()

  return {
    async search(text, signal) {
      const q = bookQuery(text)
      if (!q) return []
      const key = q.toLowerCase()
      const remembered = answers.get(key)
      if (remembered) return remembered
      const { data, error } = await client.functions.invoke('books', { body: { author: q }, signal })
      if (signal?.aborted) {
        const aborted = new Error('The search was replaced by a newer one')
        aborted.name = 'AbortError'
        throw aborted
      }
      if (error) return []
      const found = readAuthorSuggestions(data)
      // An empty answer may be a source that failed: asked again next time.
      if (answers.size > 100) answers.clear()
      if (found.length) answers.set(key, found)
      return found
    },
  }
}

export { isAbort }
