import { MAX_QUERY } from '#layers/chat/app/utils/klipy'
import type { GifPage as UiGifPage, GifResult, GifSearch } from '#layers/ui/app/utils/chat/gif'
import { translateChatError } from './chat'

/**
 * The GIF picker's provider (docs/plans/composer-rail.md in BetterReads; here the chat and the feed): KLIPY
 * through the app's own authenticated edge function `klipy-gif`, never from the browser. The function holds
 * `KLIPY_API_KEY` server-side, applies the strictest content filter and WebP only, and answers a page of
 * normalised GIFs (`data/klipy.ts` in BetterReads is the twin of this file). This module is only the
 * client's half: one call per page, every failure a German sentence the picker shows with Retry.
 *
 * The shared constants and answer parsing stay in the chat layer (`@fabkho/chat/app/utils/klipy.ts`) and
 * are re-exported here, so the stores and tests keep their imports; `supabase/functions/_shared/klipy.ts`
 * is the server's copy, held equal by `tests/klipy-shared-parity.test.ts`.
 */

export {
  CONTENT_FILTER,
  KLIPY_BASE,
  KLIPY_MEDIA_HOST,
  latestRequest,
  MAX_QUERY,
  PAGE_SIZE,
  toGif,
  toPage,
  type GifItem,
  type GifPage,
} from '#layers/chat/app/utils/klipy'

/** The language of the member (ISO 3166 alpha-2 country, as KLIPY wants `locale`). */
export const LOCALE = 'de'

/**
 * What the picker shows while nothing is searched: a bookish topic (one KLIPY search each;
 * `booktok` is where the picker opens) or KLIPY's trending.
 */
export type GifFeed = 'booktok' | 'lesen' | 'buecher' | 'trending'
export const GIF_FEEDS: readonly GifFeed[] = ['booktok', 'lesen', 'buecher', 'trending']

/** The one search words behind each topic chip (chosen for bookish results at the strictest filter). */
export const TOPIC_QUERIES: Record<Exclude<GifFeed, 'trending'>, string> = {
  booktok: 'booktok',
  lesen: 'reading',
  buecher: 'books',
}

/** What goes wrong with the provider's function; the app words each as a sentence, never a crash. */
export type GifErrorCode = 'not_configured' | 'gif_unavailable' | 'rate_limited' | 'offline' | 'unknown'

/** The sentences the picker shows for a failed provider call (each offers Retry). */
export const GIF_ERROR_WORDS: Record<GifErrorCode, string> = {
  not_configured: 'GIFs sind gerade nicht verfügbar. Bitte versuch es später noch einmal.',
  gif_unavailable: translateChatError('klipy_unavailable'),
  rate_limited: 'Zu viele GIF-Anfragen. Bitte warte einen Moment.',
  offline: translateChatError('TypeError: Failed to fetch'),
  unknown: translateChatError('klipy_unavailable'),
}

/** The function's answer: `{ items, next }` on success, `{ error: <code> }` on a clean failure (no key, upstream down). */
type KlipyAnswer = { items?: UiGifPage['items']; next?: number | null; error?: string }

/** The call this module makes (`supabase.functions.invoke`'s shape), injected so Vitest drives it without a phone. */
export type GifInvoke = (body: { q: string; page: number; feed: string; locale?: string }) =>
  Promise<{ data: unknown; error: unknown; response?: Response }>

/**
 * The picker's search: `q` empty means the chosen `feed` (the function maps it to its search words or KLIPY's
 * trending). A page is asked for in one call and an answer that is not a page is a refusal. `locale` is the
 * app's `en`/`de`; KLIPY wants `us` for English. An absent locale is left absent so the function applies its
 * own default. `word` turns a refusal code into the sentence the picker shows.
 */
export function klipySearch(invoke: GifInvoke, word: (code: GifErrorCode) => string, locale?: string): GifSearch {
  return async (q, page, feed): Promise<GifResult> => {
    let answer: Awaited<ReturnType<GifInvoke>> | null = null
    const code = locale?.trim().toLowerCase()
    try {
      answer = await invoke({
        q: q.trim().slice(0, MAX_QUERY),
        page: Math.max(1, Math.floor(page)),
        feed,
        ...(code ? { locale: code === 'en' ? 'us' : code } : {}),
      })
    } catch {
      answer = null
    }
    if (!answer) return { data: null, error: word('offline') }
    if (answer.error) return { data: null, error: word(answer.response?.status === 429 ? 'rate_limited' : 'unknown') }
    const body = answer.data as KlipyAnswer | null
    if (!body || body.error || !Array.isArray(body.items)) {
      const reason = body?.error === 'not_configured' ? 'not_configured' : body?.error === 'gif_unavailable' ? 'gif_unavailable' : 'unknown'
      return { data: null, error: word(reason) }
    }
    const next = body.next == null ? null : Number(body.next)
    if (next !== null && (!Number.isInteger(next) || next < 1)) return { data: null, error: word('unknown') }
    return {
      data: {
        items: body.items.map((item) => ({
          id: String(item.id ?? ''),
          width: Number(item.width ?? 0) || 1,
          height: Number(item.height ?? 0) || 1,
          preview: String(item.preview ?? ''),
          ...(item.title ? { title: String(item.title) } : {}),
          url: String(item.url ?? ''),
          sentWidth: Number(item.sentWidth ?? 0) || 1,
          sentHeight: Number(item.sentHeight ?? 0) || 1,
        })),
        next,
      },
      error: null,
    }
  }
}

/** The GIF picker's calls through the app's function, with the sentences of the app for what goes wrong. */
export function createKlipy({ invoke, locale = LOCALE }: { invoke: GifInvoke; locale?: string }) {
  const search = klipySearch(invoke, (code) => GIF_ERROR_WORDS[code], locale)
  return {
    /**
     * Search (`q` set), or with `q` empty the `feed`: a topic's search or trending. `page` starts
     * at 1; the page's `next` is the one after.
     */
    gifs(q: string, page = 1, feed: GifFeed = 'trending'): Promise<GifResult> {
      return search(q, page, feed)
    },
  }
}
