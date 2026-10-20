// Covers stored with the book: the pure parts (names, matching, query URLs).
// No Deno, no network here, so Vitest runs this file as it runs catalog.ts;
// index.ts does the fetching and the storing.
//
// Sources, as in the layout prototype's browser lookup (design-variants/b/kit/covers.ts), now asked
// from our server: a book's cover from the catalogue search (Apple Books, then Open Library: the
// `cover` of the member's picked suggestion, or the best hit when a backfill searches); a series' or
// film's poster from Apple TV (tvSeason art) and Wikipedia's lead image (German article, then the
// English one it links to). "(2005)" after a title marks a film: Wikipedia first, then Apple.

import { normalise } from './catalog.ts'

/** A poster is bigger than a thumbnail; Apple TV's square season art at this edge. */
export const POSTER_SIZE = 600
/** The size of a stored book cover (Apple's artwork URL carries its size). */
export const COVER_SIZE = { width: 400, height: 600 } as const
/** A title with no poster is asked for again after this many days. */
export const POSTER_RETRY_DAYS = 7

export type StoredKind = 'books' | 'screens'

// ---------------------------------------------------------------- batches

/** How many previews one batch call carries: the rows of the search list (BOOK_SEARCH_MAX). */
export const MAX_PREVIEW_BATCH = 8
/** A batch answer stops adding images after this many bytes; the rest come back as null and are asked for again. */
export const MAX_PREVIEW_BATCH_BYTES = 1_500_000

/** Standard base64 of `bytes` (chunked, so a few hundred kB do not overflow the call stack). */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }
  return btoa(binary)
}

/**
 * The previews of a batch call as the answer carries them: one entry per asked-for item, in order, `null` for
 * one that could not be had or would push the answer over MAX_PREVIEW_BATCH_BYTES. One call replaces one
 * Edge Function invocation per cover (web/AGENTS.md, "Edge Function calls").
 */
export function previewAnswer(images: readonly (Uint8Array | null)[]): (string | null)[] {
  let total = 0
  return images.map((bytes) => {
    if (!bytes || total + bytes.length > MAX_PREVIEW_BATCH_BYTES) return null
    total += bytes.length
    return toBase64(bytes)
  })
}

/** The distinct strings of a batch request, at most MAX_PREVIEW_BATCH; anything else is dropped. */
export function previewRequest(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 1024))].slice(
    0,
    MAX_PREVIEW_BATCH,
  )
}

// ------------------------------------------------------------------ names

/** Lower-case hex of SHA-256 of `text`, cut to 32 characters (128 bits: plenty for a file name). */
export async function nameHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
}

/** The extension an image is stored under by its first bytes; null for what the bucket does not take (GIF, unknown). */
export function imageExtension(bytes: Uint8Array): 'jpg' | 'png' | 'webp' | null {
  if (bytes.length < 12) return null
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg'
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  return null
}

export const MIME: Record<'jpg' | 'png' | 'webp', string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

/** The path in the bucket `covers`; what the database's `cover` columns repeat as a check. */
export function storedPath(kind: StoredKind, hash: string, ext: 'jpg' | 'png' | 'webp'): string {
  return `${kind}/${hash}.${ext}`
}

/** Whether a path is one this function could have answered (and the database would accept). */
export function isBookCoverPath(value: unknown): value is string {
  return typeof value === 'string' && /^books\/[0-9a-f]{32}\.(jpg|png|webp)$/.test(value)
}

// ----------------------------------------------------------------- titles

/** "Stolz und Vorurteil (2005)" → the year (a film) and the title without it. */
export function splitYear(title: string): { base: string; year: string | null } {
  const year = title.match(/\((\d{4})\)\s*$/)?.[1] ?? null
  return { base: title.replace(/\s*\(\d{4}\)\s*$/, '').trim(), year }
}

/** A screen title as it may be looked up: one to 120 characters after trimming. */
export function cleanScreenTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const title = value.replace(/\s+/g, ' ').trim()
  return title.length >= 1 && title.length <= 120 ? title : null
}

/** At most three distinct titles (the profile keeps three), in the order given. */
export function cleanScreenTitles(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const titles: string[] = []
  for (const raw of value) {
    const title = cleanScreenTitle(raw)
    if (!title || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    titles.push(title)
    if (titles.length === 3) break
  }
  return titles
}

/**
 * Whether a catalogue hit is the book a row names: the titles are the same, or one begins with the
 * other ("Ich bin Legende" and "Ich bin Legende: Roman"), on the folded text.
 */
export function sameBook(wanted: string, found: string): boolean {
  const a = normalise(wanted)
  const b = normalise(found)
  return a !== '' && b !== '' && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))
}

// ---------------------------------------------------------------- Apple TV

type SeasonHit = { collectionName?: string; artworkUrl100?: string }

/** Apple's search for a series' seasons (square artwork). */
export function seasonSearchUrl(base: string, title: string): string {
  const query = new URLSearchParams({ term: title, media: 'tvShow', entity: 'tvSeason', country: 'de', limit: '10' })
  return `${base.replace(/\/+$/, '')}/search?${query}`
}

/** The artwork of the first season whose name begins with the title, at poster size; null when none does. */
export function posterFromSeasons(body: unknown, title: string): string | null {
  const results = (body as { results?: SeasonHit[] } | null)?.results
  if (!Array.isArray(results)) return null
  const wanted = normalise(title)
  if (!wanted) return null
  const hit = results.find((r) => normalise(r.collectionName ?? '').startsWith(wanted))
  return hit?.artworkUrl100?.replace(/\/\d+x\d+bb\.(?:jpg|jpeg|png|webp)$/, `/${POSTER_SIZE}x${POSTER_SIZE}bb.jpg`) ?? null
}

// --------------------------------------------------------------- Wikipedia

export type WikiPage = { title: string; thumbnail?: { source: string }; langlinks?: { '*': string }[] }

/** Wikipedia's API of a language; a `base` (the tests' stub) is `<base>/<lang>/w/api.php` instead. */
export function wikiEndpoint(base: string, lang: string): string {
  return base ? `${base.replace(/\/+$/, '')}/${lang}/w/api.php` : `https://${lang}.wikipedia.org/w/api.php`
}

/** A MediaWiki query for the lead image and the English article of pages found by `params`. */
export function wikiQueryUrl(endpoint: string, params: Record<string, string>): string {
  const query = new URLSearchParams({
    action: 'query',
    ...params,
    prop: 'pageimages|langlinks',
    lllang: 'en',
    piprop: 'thumbnail',
    pithumbsize: '400',
    pilicense: 'any',
    format: 'json',
  })
  return `${endpoint}?${query}`
}

export function wikiPages(body: unknown): WikiPage[] {
  const pages = (body as { query?: { pages?: Record<string, WikiPage> } } | null)?.query?.pages
  return pages && typeof pages === 'object' ? Object.values(pages) : []
}

/** The German article the title names (exactly, or the first that begins with it). */
export function pickWikiArticle(pages: readonly WikiPage[], title: string): WikiPage | undefined {
  const wanted = normalise(title)
  return (
    pages.find((p) => normalise(p.title) === wanted) ?? pages.find((p) => normalise(p.title).startsWith(wanted))
  )
}

/** Only https images from Wikimedia are poster sources. */
export function thumbnailOf(page: WikiPage | undefined): string | null {
  const source = page?.thumbnail?.source
  return typeof source === 'string' && /^https?:\/\//.test(source) ? source : null
}

/** The title of the English article a German one links to. */
export function englishTitle(page: WikiPage | undefined): string | null {
  return page?.langlinks?.[0]?.['*'] ?? null
}

// ----------------------------------------------------------------- secrets

/** Equal strings, compared in constant time (hashes of both, so the length leaks nothing either); never for an empty secret. */
export async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ])
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!
  return diff === 0 && expected.length > 0
}
