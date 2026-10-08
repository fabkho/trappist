// What the function `gifs` makes of GIPHY (the GIF picker in the chat). Plain
// TypeScript without Deno or npm imports, so the web app's Vitest suite reads
// it too (web/tests/gifs.test.ts).
//
// Privacy (the owner's decision, docs/parity.md "Chat", the privacy policy):
// the phone never talks to GIPHY. The function searches with its own key, hands
// the picker only ids and sizes, streams the previews through itself, and
// copies a chosen GIF into our storage, so GIPHY sees the search words and our
// server, never a member, her IP or her account.

/** One result as the picker gets it: no URL of GIPHY's, the preview comes through the function. */
export type GifItem = { id: string; width: number; height: number }
export type GifPage = { items: GifItem[]; next: number | null }

/** Results per page: small, so the free beta key (100 calls an hour) holds while testing. */
export const PAGE_SIZE = 12
/** GIPHY's content rating for everything the picker shows (owner's decision). */
export const RATING = 'pg'
/** A stored GIF may be at most this big (the bucket's own limit is the same). */
export const MAX_GIF_BYTES = 2 * 1024 * 1024
/** A preview streamed to the picker may be at most this big. */
export const MAX_PREVIEW_BYTES = 3 * 1024 * 1024
export const MAX_QUERY = 50

/** GIPHY's ids are short alphanumerics; anything else never reaches a URL. */
export const isGifId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9]{1,64}$/.test(id)

export const isUuid = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)

type Rendition = { url?: string; webp?: string; width?: string | number; height?: string | number; size?: string | number }
export type GiphyGif = { id?: string; images?: Record<string, Rendition | undefined> }

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * The search URL (or trending without `q`), with the key; never logged, never returned. A
 * member's words are searched as German (`lang`); a topic's own words say their language.
 */
export function giphyUrl(
  base: string,
  key: string,
  q: string | null,
  offset: number,
  { limit = PAGE_SIZE, lang = 'de' }: { limit?: number; lang?: string } = {},
): string {
  const params = new URLSearchParams({
    api_key: key,
    limit: String(limit),
    offset: String(Math.max(0, Math.floor(offset))),
    rating: RATING,
  })
  if (q) {
    params.set('q', q)
    params.set('lang', lang)
  }
  return `${base.replace(/\/+$/, '')}/v1/gifs/${q ? 'search' : 'trending'}?${params}`
}

// ------------------------------------------------------------- topics

/**
 * The picker opens on bookish GIFs, not on GIPHY's general trending (owner's decision, test
 * round 2). GIPHY has no BookTok feed of its own, so a topic is a blend of a few searches whose
 * results were the most bookish at rating PG: their pages interleaved, each search giving its
 * share of the dozen. „Trending“ (GIPHY's trending) stays as a chip of its own.
 */
export const TOPICS = {
  booktok: [
    { q: 'booktok', lang: 'en' },
    { q: 'bookworm', lang: 'en' },
    { q: 'book lover', lang: 'en' },
  ],
  lesen: [
    { q: 'reading', lang: 'en' },
    { q: 'reading a book', lang: 'en' },
  ],
  buecher: [
    { q: 'books', lang: 'en' },
    { q: 'library', lang: 'en' },
    { q: 'bookstore', lang: 'en' },
  ],
} as const satisfies Record<string, ReadonlyArray<{ q: string; lang: string }>>
export type Topic = keyof typeof TOPICS

export const isTopic = (topic: unknown): topic is Topic => typeof topic === 'string' && Object.hasOwn(TOPICS, topic)

/** How many GIFs each of a topic's searches gives to a page of a dozen. */
export const topicLimit = (topic: Topic) => Math.ceil(PAGE_SIZE / TOPICS[topic].length)

/**
 * A topic's page from its searches' pages (in the topic's order; null for one that failed),
 * taken in turns, each GIF once. `offset` counts per search: every search was asked from it
 * with `limit`, and the next page asks each from `offset + limit`, while any of them has more.
 */
export function blendPages(
  pages: Array<{ page: GifPage; previews: Map<string, string> } | null>,
  offset: number,
  limit: number,
): { page: GifPage; previews: Map<string, string> } {
  const items: GifItem[] = []
  const previews = new Map<string, string>()
  const seen = new Set<string>()
  const lists = pages.map((p) => p?.page.items ?? [])
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest; i++) {
    for (const [n, list] of lists.entries()) {
      const gif = list[i]
      if (!gif || seen.has(gif.id)) continue
      seen.add(gif.id)
      items.push(gif)
      const url = pages[n]?.previews.get(gif.id)
      if (url) previews.set(gif.id, url)
    }
  }
  const more = pages.some((p) => p !== null && p.page.next !== null)
  return { page: { items, next: more ? offset + limit : null }, previews }
}

export function giphyGifUrl(base: string, key: string, id: string): string {
  return `${base.replace(/\/+$/, '')}/v1/gifs/${encodeURIComponent(id)}?${new URLSearchParams({ api_key: key })}`
}

/** A search's answer as the picker gets it, and where each preview lives (kept by the function). */
export function readPage(
  body: { data?: GiphyGif[]; pagination?: { offset?: number; count?: number; total_count?: number } },
  offset: number,
): { page: GifPage; previews: Map<string, string> } {
  const previews = new Map<string, string>()
  const items: GifItem[] = []
  for (const gif of body.data ?? []) {
    const preview = gif.images?.fixed_width
    if (!isGifId(gif.id) || !preview) continue
    const width = num(preview.width)
    const height = num(preview.height)
    const url = preview.webp || preview.url
    if (!width || !height || !url) continue
    items.push({ id: gif.id, width, height })
    previews.set(gif.id, url)
  }
  const count = body.pagination?.count ?? items.length
  const total = body.pagination?.total_count ?? 0
  const next = count > 0 && offset + count < total ? offset + count : null
  return { page: { items, next }, previews }
}

/**
 * The rendition a sent GIF is stored as: `downsized` (GIPHY keeps it under
 * 2 MB, sharp enough for a bubble), else `fixed_width` (200 px wide). GIF only,
 * so every phone shows it as it is.
 */
export function pickRendition(gif: GiphyGif): { url: string; width: number; height: number } | null {
  for (const name of ['downsized', 'fixed_width']) {
    const r = gif.images?.[name]
    if (!r?.url) continue
    const size = num(r.size)
    if (size && size > MAX_GIF_BYTES) continue
    const width = num(r.width)
    const height = num(r.height)
    if (width && height) return { url: r.url, width, height }
  }
  return null
}

/** Only GIPHY's own media hosts (and the test stub's) are fetched from. */
export function mediaHostAllowed(url: string, extraHost: string | null): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  if (extraHost && host === extraHost.toLowerCase()) return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  return parsed.protocol === 'https:' && /(^|\.)giphy\.com$/.test(host)
}

/** Where a preview lives when the function no longer remembers the search (another instance). */
export const fallbackPreviewUrl = (mediaBase: string, id: string) =>
  `${mediaBase.replace(/\/+$/, '')}/media/${encodeURIComponent(id)}/200w.webp`

/** A GIF file starts with GIF87a or GIF89a. */
export function looksLikeGif(bytes: Uint8Array): boolean {
  return bytes.length > 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
}

/** The member's id from her (already verified) token. */
export function subjectOf(authorization: string | null): string | null {
  const token = authorization?.replace(/^Bearer\s+/i, '') ?? ''
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)))
    return isUuid(json.sub) ? json.sub : null
  } catch {
    return null
  }
}
