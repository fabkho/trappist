import {
  createKlipy as createLayerKlipy,
  customerIdFor as layerCustomerIdFor,
  klipyUrl as layerKlipyUrl,
  type GifPage,
  type KlipyOptions as LayerKlipyOptions,
} from '#layers/chat/app/utils/klipy'
import { failed, loaded, type Loaded } from './result'
import { translateChatError } from './chat'

/**
 * The GIF picker's KLIPY client lives in the chat layer (`@fabkho/chat` `app/utils/klipy.ts`, docs/plans/groups.md, „Port to
 * BetterReads“): the URLs, the answers' reading, the request guard and the calls, with codes for what goes wrong. What stays
 * here is this app's: the topic chips and their search words (German chips, English words), the language, the salt of the
 * `customer_id` hash, and the sentences. The rest is re-exported, so the stores, the pages and the tests keep their imports.
 */

export {
  CONTENT_FILTER,
  KLIPY_BASE,
  KLIPY_MEDIA_HOST,
  klipyShareUrl,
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

/** The search URL in this app's language (see the layer's `klipyUrl`). */
export function klipyUrl(key: string, q: string | null, page: number, customerId: string | null): string {
  return layerKlipyUrl(key, q, page, customerId, LOCALE)
}

/**
 * The opaque id KLIPY ranks by, from this app's own label and the member's id. The label is unchanged since the first release
 * on purpose: a new one would make every member a new user to KLIPY.
 */
export function customerIdFor(memberId: string): Promise<string | null> {
  return layerCustomerIdFor(memberId, 'bookretreats-klipy:')
}

export type KlipyOptions = Pick<LayerKlipyOptions, 'key' | 'customerId' | 'fetchImpl'>

/** The GIF picker's calls to KLIPY, with the sentences of the app for what goes wrong. */
export function createKlipy({ key, customerId, fetchImpl }: KlipyOptions) {
  const klipy = createLayerKlipy({ key, locale: LOCALE, topics: { ...TOPIC_QUERIES, trending: null }, customerId, fetchImpl })

  return {
    /**
     * Search (`q` set), or with `q` empty the `feed`: a topic's search or trending. `page` starts
     * at 1; the page's `next` is the one after.
     */
    async gifs(q: string, page = 1, feed: GifFeed = 'trending'): Promise<Loaded<GifPage>> {
      const result = await klipy.gifs(q, page, feed)
      if (result.ok) return loaded(result.value)
      return failed(translateChatError(result.error === 'network' ? 'failed to fetch' : 'klipy_unavailable'))
    },

    share: klipy.share,
  }
}
