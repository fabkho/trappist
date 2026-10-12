import type { SupabaseClient } from '@supabase/supabase-js'
import { imageType } from './chat'
import { bookQuery, isAbort } from './bookSearch'
import type { ScreenKind } from './more'

/**
 * The search behind „Lieblings-Serien & Filme“ (`components/wizard/ScreenSearchPalette.vue`), as the book search
 * is behind the book lists (`bookSearch.ts`): the phone asks only our Edge Function `screens`
 * (supabase/functions/screens), which asks TMDB from our server, and streams the posters through itself, so
 * nobody else learns what she types or sees. A suggestion fills the row with the TMDB entry; its poster (TMDB's
 * path) travels with the row as `ScreenRow.posterSource` until the list is saved, when our server keeps a copy
 * (`createProfile().setMore` / `saveMore`). `poster()` below is only the preview in the suggestion list.
 */

/** One suggestion: what the function answers (supabase/functions/screens/tmdb.ts, ScreenHit). */
export type ScreenSuggestion = {
  tmdbId: number
  kind: ScreenKind
  title: string
  year: number | null
  /** TMDB's path of the poster (`/abc.jpg`), null for none. */
  poster: string | null
}

/** The list never shows more. */
export const SCREEN_SEARCH_MAX = 8

/** Only well-formed suggestions get through; anything else is dropped, not shown half. */
export function readScreenSuggestions(data: unknown): ScreenSuggestion[] {
  const items = (data as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items
    .flatMap((item) => {
      const it = item as { tmdb_id?: unknown; kind?: unknown; title?: unknown; year?: unknown; poster?: unknown } | null
      if (typeof it?.title !== 'string' || !it.title.trim()) return []
      if (it.kind !== 'movie' && it.kind !== 'tv') return []
      if (typeof it.tmdb_id !== 'number' || !Number.isInteger(it.tmdb_id) || it.tmdb_id <= 0) return []
      return [
        {
          tmdbId: it.tmdb_id,
          kind: it.kind,
          title: it.title.trim(),
          year: typeof it.year === 'number' && Number.isInteger(it.year) ? it.year : null,
          poster: typeof it.poster === 'string' && it.poster ? it.poster : null,
        } satisfies ScreenSuggestion,
      ]
    })
    .slice(0, SCREEN_SEARCH_MAX)
}

/** What identifies a suggestion in a list: the TMDB entry (a film and a series of one id are two). */
export const screenSuggestionKey = (s: Pick<ScreenSuggestion, 'kind' | 'tmdbId'>) => `${s.kind}:${s.tmdbId}`

export type ScreenSearch = {
  /**
   * The suggestions for what she typed, in TMDB's order. Any failure (offline, the function, TMDB) is an empty
   * list: the field works without them. Rejects with an AbortError when `signal` aborts.
   */
  search: (text: string, signal?: AbortSignal) => Promise<ScreenSuggestion[]>
  /** A poster as an object URL, through the function (`w154`, the list's thumbnails); null when there is none. Remembered for the session. */
  poster: (path: string) => Promise<string | null>
  /** The object URL of a poster `poster()` has already loaded, or null: what a list shows at once for a title just picked. */
  posterNow: (path: string) => string | null
}

export function createScreenSearch(client: SupabaseClient): ScreenSearch {
  const answers = new Map<string, ScreenSuggestion[]>()
  const posters = new Map<string, Promise<string | null>>()
  const loaded = new Map<string, string>()

  return {
    async search(text, signal) {
      const q = bookQuery(text)
      if (!q) return []
      const key = q.toLowerCase()
      const remembered = answers.get(key)
      if (remembered) return remembered
      const { data, error } = await client.functions.invoke('screens', { body: { q }, signal })
      if (signal?.aborted) {
        const aborted = new Error('The search was replaced by a newer one')
        aborted.name = 'AbortError'
        throw aborted
      }
      if (error) return []
      const found = readScreenSuggestions(data)
      // An empty answer may be a source that failed: asked again next time.
      if (answers.size > 100) answers.clear()
      if (found.length) answers.set(key, found)
      return found
    },

    poster(path) {
      const remembered = posters.get(path)
      if (remembered) return remembered
      const loading = (async () => {
        const { data, error } = await client.functions.invoke<Blob>(`screens?poster=${encodeURIComponent(path)}&size=w154`, {
          method: 'GET',
        })
        if (error || !(data instanceof Blob) || data.size === 0) return null
        const head = new Uint8Array(await data.slice(0, 12).arrayBuffer())
        const type = imageType(head)
        if (!type.startsWith('image/')) return null
        return URL.createObjectURL(new Blob([data], { type }))
      })().catch(() => null)
      posters.set(path, loading)
      // A failed poster may load next time.
      void loading.then((got) => {
        if (got === null) posters.delete(path)
        else loaded.set(path, got)
      })
      return loading
    },

    posterNow(path) {
      return loaded.get(path) ?? null
    },
  }
}

export { isAbort }
