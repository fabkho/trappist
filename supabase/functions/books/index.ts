// Edge Function `books`: the book search behind every book list of the profile
// (Top 3, Nicht meins, SuB-Leichen), without the phone ever talking to Apple
// or Open Library (the same decision as the GIF search; the privacy policy
// says so).
//
//   POST {q}             → {items: [{title, author, year, cover}]}, at most 8, best first;
//                          an empty list when the sources fail (free typing always works)
//   POST {q, stream: true}
//                        the same as a text/event-stream: `data: {items, partial: true}` when Apple has
//                        answered (about 0.5 s) and Open Library, the slower source (about 1 s, up to 3.5 s),
//                        has not, then `data: {items}` with both merged. One event only when there is
//                        nothing to show early (cached, Apple failed or resting, Open Library first).
//   POST {author}        → {items: [{key, name, top_work, works}]}, at most 8, best first: the names for
//                          the field "Auto-Buy-Autor:innen" (Open Library's author index alone, cleaned and
//                          ranked by readers in catalog.ts); an empty list when Open Library fails, times out
//                          or says "too many", or when the words are shorter than two characters
//   GET  ?cover=<url>    the cover's bytes, fetched by the function from Apple's
//                        or Open Library's cover hosts only
//   POST {covers: [url]} the covers of a whole suggestion list in one call (at most 8, the same hosts as
//                        GET ?cover=) → {covers: [base64 | null, …]} in the order asked; one invocation
//                        instead of one per cover (web/AGENTS.md, "Edge Function calls"). GET stays for older apps
//   POST {store: <url>}  the cover of a picked suggestion, fetched once from those hosts and
//                        kept in our own bucket `covers` → {cover: "books/<hash>.jpg"} (null when it
//                        could not be kept); the app passes the path on to set_books()
//   POST {screens: [t]}  the posters of up to three series or film titles (Apple TV, then
//                        Wikipedia; the other way round for "Title (2005)", a film), looked up
//                        once per title and kept in `covers` → {stored: n}
//   POST {backfill: {limit?, offset?, only?}}
//                        SERVICE ROLE ONLY (the secret key as the bearer token): gives the books
//                        without a cover the best catalogue hit's cover and the screen titles without
//                        one a poster; see README "Covers: backfill" for the loop
//
// Only for a signed-in member with a profile who is not banned (JWT verified
// by the gateway; books_allowed() asked with her token; the wizard uses it
// before her profile is complete). Apple and Open Library see our server's
// address and the typed words, never a member, her IP or her token. No key.
//
// Environment (README: "Production: enabling the book search"):
//   BOOKS_APPLE_BASE        default https://itunes.apple.com (the tests point it at a stub)
//   BOOKS_OPENLIBRARY_BASE  default https://openlibrary.org (likewise)
//   BOOKS_COVERS_BASE       default https://covers.openlibrary.org (likewise)
//   BOOKS_ANSWER_MS         how long an answer is remembered, default 600000 (10 min)
//   BOOKS_APPLE_REST_MS     how long Apple is left alone after a 403/429, default 60000
//                           (the tests shorten both, so a second run asks again)
//   BOOKS_OPENLIBRARY_REST_MS  the same for Open Library's author search, default 60000
//   SCREENS_WIKI_BASE       default https://<lang>.wikipedia.org/w/api.php; a base is
//                           <base>/<lang>/w/api.php (the tests point it at a stub)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  provided by the runtime
//                           (the service role key writes the bucket and the cover columns)
//
// Search logic, ranking and de-duplication: catalog.ts (from Libellus). Names, matching and query URLs of
// the stored covers: covers.ts.

import {
  appleArtwork,
  appleSearchUrl,
  AUTHORS_ENOUGH,
  cleanQuery,
  coverHostAllowed,
  fromApple,
  fromOpenLibrary,
  fromOpenLibraryAuthors,
  looksLikeImage,
  MAX_COVER_BYTES,
  mergeAuthors,
  mergeBooks,
  normalise,
  openLibraryAuthorsUrl,
  openLibrarySearchUrl,
  type AuthorCandidate,
  type AuthorHit,
  type BookHit,
  type Candidate,
} from './catalog.ts'
import {
  cleanScreenTitles,
  englishTitle,
  imageExtension,
  MIME,
  nameHash,
  previewAnswer,
  previewRequest,
  pickWikiArticle,
  posterFromSeasons,
  sameBook,
  seasonSearchUrl,
  splitYear,
  storedPath,
  thumbnailOf,
  wikiEndpoint,
  wikiPages,
  wikiQueryUrl,
  COVER_SIZE,
  secretsMatch,
  type StoredKind,
  type WikiPage,
} from './covers.ts'

const env = (name: string) => Deno.env.get(name) ?? ''
const appleBase = () => env('BOOKS_APPLE_BASE') || 'https://itunes.apple.com'
const openLibraryBase = () => env('BOOKS_OPENLIBRARY_BASE') || 'https://openlibrary.org'
const coversBase = () => env('BOOKS_COVERS_BASE') || 'https://covers.openlibrary.org'
const wikiBase = () => env('SCREENS_WIKI_BASE')
/** The stub's host, when the tests point the bases at one; real hosts need no exception. */
const extraHosts = () =>
  [appleBase(), openLibraryBase(), coversBase(), wikiBase() || 'https://de.wikipedia.org'].flatMap((base) => {
    try {
      const host = new URL(base).hostname
      return /(^|\.)(apple\.com|openlibrary\.org|wikipedia\.org)$/.test(host) ? [] : [host]
    } catch {
      return []
    }
  })

/** Open Library asks heavy users to name themselves. */
const USER_AGENT = 'Trappist book search (keepupwithnina@web.de)'
/** A source that has not answered by then is left out of this answer. */
const SOURCE_TIMEOUT_MS = 3500

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  // A preflight is an invocation too: let the browser keep the answer (Chrome caps it at 2 h, Safari at 10 min).
  'Access-Control-Max-Age': '86400',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

// ------------------------------------------------------------- who asks

// Per isolate, and production boots a fresh isolate for nearly every request (the Edge Logs show `Boot` +
// `Shutdown (EarlyDrop)` per invocation): this memory almost never hits. What saves the `books_allowed` round
// trips is asking fewer times, i.e. the batch call (web/AGENTS.md, "Edge Function calls"), not this map.
const allowedUntil = new Map<string, number>()

/** Signed in, a profile, not banned; remembered for a minute per token (covers come several at a time). */
async function memberAllowed(authorization: string): Promise<boolean> {
  const now = Date.now()
  if ((allowedUntil.get(authorization) ?? 0) > now) return true
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/books_allowed`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: authorization, 'Content-Type': 'application/json' },
    body: '{}',
  })
  const ok = res.ok && (await res.json()) === true
  if (ok) {
    if (allowedUntil.size > 500) allowedUntil.clear()
    allowedUntil.set(authorization, now + 60_000)
  }
  return ok
}

// ------------------------------------------------------------ the search

/** Answers this instance gave, by normalised query, for ten minutes: backspacing asks nobody again. */
const answers = new Map<string, { at: number; items: BookHit[] }>()
const ms = (name: string, fallback: number) => {
  const n = Number(env(name))
  return Number.isFinite(n) && n >= 0 && env(name) !== '' ? n : fallback
}
const answerMs = () => ms('BOOKS_ANSWER_MS', 10 * 60_000)
/**
 * Apple's Search API allows about 20 calls a minute from one address, and
 * every member's search comes from ours. When Apple says no (403, 429), it is
 * left alone for a minute and Open Library answers alone.
 */
let appleRestingUntil = 0

/**
 * The same for Open Library, which asks for about one request a second: after a 403/429 the author search (the one
 * mode that leans on it alone) answers an empty list for a minute without asking (BOOKS_OPENLIBRARY_REST_MS).
 */
let openLibraryRestingUntil = 0

async function ask(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) })
  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      if (url.startsWith(appleBase())) appleRestingUntil = Date.now() + ms('BOOKS_APPLE_REST_MS', 60_000)
      if (url.startsWith(openLibraryBase())) openLibraryRestingUntil = Date.now() + ms('BOOKS_OPENLIBRARY_REST_MS', 60_000)
    }
    throw new Error(`answered ${res.status}`)
  }
  return res.json()
}

/**
 * The suggestions for a query. `onApple` gets the list Apple's answer alone makes (about half a second) when
 * Open Library, the slower source, has not answered yet; the full list is the return value. Nothing is
 * reported early when Apple fails or finds nothing, or when Open Library was first.
 */
async function search(q: string, onApple?: (items: BookHit[]) => void): Promise<BookHit[]> {
  const key = normalise(q)
  const remembered = answers.get(key)
  if (remembered && Date.now() - remembered.at < answerMs()) return remembered.items

  let openLibraryDone = false
  const appleAsked =
    Date.now() < appleRestingUntil
      ? Promise.reject(new Error('resting'))
      : ask(appleSearchUrl(appleBase(), q)).then((body) => fromApple(body))
  const openLibraryAsked = ask(openLibrarySearchUrl(openLibraryBase(), q), { 'User-Agent': USER_AGENT }).then((body) => {
    openLibraryDone = true
    return fromOpenLibrary(body, coversBase())
  })
  if (onApple) {
    void appleAsked
      .then((candidates) => {
        const items = mergeBooks(q, { apple: candidates })
        if (!openLibraryDone && items.length) onApple(items)
      })
      .catch(() => {})
  }
  const [apple, openlibrary] = await Promise.allSettled([appleAsked, openLibraryAsked])
  const found: { apple?: Candidate[]; openlibrary?: Candidate[] } = {}
  if (apple.status === 'fulfilled') found.apple = apple.value
  if (openlibrary.status === 'fulfilled') found.openlibrary = openlibrary.value
  const items = mergeBooks(q, found)
  // Only a full answer is remembered: a failed source may answer next time.
  if (apple.status === 'fulfilled' && openlibrary.status === 'fulfilled') {
    if (answers.size > 500) answers.clear()
    answers.set(key, { at: Date.now(), items })
  }
  return items
}

/**
 * The same search as a server-sent event stream: `{items, partial: true}` as soon as Apple has answered, then
 * `{items}` with everything merged, and the stream ends. The app that asks for it (`stream: true`) shows the
 * first list at once and lets the second take its place (data/bookSearch.ts, `mergeLate`).
 */
function searchStream(q: string): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      // The app may be gone (a newer keystroke): the search still ends, so backspacing finds its answer.
      const send = (event: { items: BookHit[]; partial?: true }) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          /* closed */
        }
      }
      try {
        const items = await search(q, (partial) => send({ items: partial, partial: true }))
        send({ items })
      } catch {
        send({ items: [] })
      }
      try {
        controller.close()
      } catch {
        /* closed */
      }
    },
  })
  return new Response(body, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  })
}

// ----------------------------------------------------------- the authors

/** Author answers by normalised query, for ten minutes (their own list: a name and a title are different questions). */
const authorAnswers = new Map<string, { at: number; items: AuthorHit[] }>()

/**
 * The names for a query: Open Library's author search with the words as typed, and, when that gives fewer than
 * AUTHORS_ENOUGH useful names, the last word as a prefix as well (it matches whole words only). Never throws:
 * a failing source is an empty list. Only an answer from every request that was made is remembered.
 */
async function searchAuthors(q: string): Promise<AuthorHit[]> {
  const key = normalise(q)
  const remembered = authorAnswers.get(key)
  if (remembered && Date.now() - remembered.at < answerMs()) return remembered.items

  // Open Library said "too many": nobody asks it again for a minute (the field works with the typed name).
  if (Date.now() < openLibraryRestingUntil) return []

  const lists: AuthorCandidate[][] = []
  let complete = true
  for (const prefix of [false, true]) {
    if (prefix && mergeAuthors(lists).length >= AUTHORS_ENOUGH) break
    const url = openLibraryAuthorsUrl(openLibraryBase(), q, { prefix })
    if (!url) {
      // No words left to ask for (only Solr's syntax): nothing to remember either.
      if (!prefix) return []
      continue
    }
    try {
      lists.push(fromOpenLibraryAuthors(await ask(url, { 'User-Agent': USER_AGENT })))
    } catch {
      // The words as typed failed (a timeout, a 5xx, a 429): the prefix would fail the same way and cost the
      // palette another wait, so the answer is what there is (nothing), and it is not remembered.
      complete = false
      break
    }
  }
  const items = mergeAuthors(lists)
  if (complete) {
    if (authorAnswers.size > 500) authorAnswers.clear()
    authorAnswers.set(key, { at: Date.now(), items })
  }
  return items
}

// ------------------------------------------------------------- covers

/** The bytes of a cover from one of the cover hosts (and wherever it redirects to); null for anything else. */
async function fetchImage(url: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const hosts = extraHosts()
  if (!coverHostAllowed(url, hosts)) return null
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  })
  // Open Library redirects to the Internet Archive; wherever it lands must be a cover host too.
  if (!res.ok || !res.body || !coverHostAllowed(res.url || url, hosts)) return null
  if (Number(res.headers.get('content-length') ?? '0') > MAX_COVER_BYTES) return null
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX_COVER_BYTES || !looksLikeImage(bytes)) return null
  return bytes
}

/**
 * The covers of a whole suggestion list in one call (`{covers: [url, …]}`, at most MAX_PREVIEW_BATCH): the
 * answer is `{covers: [base64 | null, …]}` in the order asked. The app used to ask once per cover; every ask was
 * an invocation of its own (and a `books_allowed` round trip), and there is one isolate per request, so
 * nothing was shared. The same hosts, the same limits as `cover()`.
 */
async function coverBatch(value: unknown): Promise<Response> {
  const urls = previewRequest(value)
  const hosts = extraHosts()
  const images = await Promise.all(urls.map((url) => (coverHostAllowed(url, hosts) ? fetchImage(url).catch(() => null) : null)))
  return json(200, { covers: previewAnswer(images) })
}

async function cover(url: string): Promise<Response> {
  const hosts = extraHosts()
  if (!coverHostAllowed(url, hosts)) return json(400, { error: 'bad_request' })
  const bytes = await fetchImage(url)
  if (!bytes) return json(404, { error: 'not_found' })
  // As octet-stream: supabase-js hands the app a Blob for that; the app sniffs the type.
  return new Response(bytes, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=86400' },
  })
}

// ------------------------------------------------- our copy of a cover

const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY')

/** A database function as the service role (PostgREST). */
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const key = serviceKey()
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

/**
 * Fetches the cover once, from our server, and keeps our own copy in the bucket `covers` under a name made of
 * `nameFrom` (so the same book or title is one file, however often it is picked). The path to save with the
 * book, or null when the source did not give an image the bucket takes. Apple's artwork is asked for at the
 * size the shelves need, not the thumbnail's.
 */
async function storeCover(source: string, kind: StoredKind, nameFrom: string = source): Promise<string | null> {
  const url = kind === 'books' ? appleArtwork(source, COVER_SIZE.width, COVER_SIZE.height) : source
  const bytes = await fetchImage(url)
  const ext = bytes ? imageExtension(bytes) : null
  if (!bytes || !ext) return null
  const path = storedPath(kind, await nameHash(kind === 'books' ? url : nameFrom), ext)
  const key = serviceKey()
  const res = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/covers/${path}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': MIME[ext], 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' },
    body: bytes,
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`storage: ${res.status} ${await res.text()}`)
  await res.body?.cancel()
  return path
}

// ----------------------------------------------------- series and films

const askWiki = async (lang: string, params: Record<string, string>): Promise<WikiPage[]> =>
  wikiPages(await ask(wikiQueryUrl(wikiEndpoint(wikiBase(), lang), params), { 'User-Agent': USER_AGENT }))

/** Apple TV's season art: square, matched on the title. */
async function appleTvPoster(title: string): Promise<string | null> {
  if (Date.now() < appleRestingUntil) throw new Error('resting')
  return posterFromSeasons(await ask(seasonSearchUrl(appleBase(), title)), title)
}

/** The lead image of the German article the title names, else of the English one it links to. */
async function wikipediaPoster(title: string): Promise<string | null> {
  const found = await askWiki('de', { generator: 'search', gsrsearch: title, gsrlimit: '5' })
  const page = pickWikiArticle(found, title)
  const direct = thumbnailOf(page)
  if (direct) return direct
  const english = englishTitle(page)
  const pages = english
    ? await askWiki('en', { titles: english })
    : await askWiki('en', { generator: 'search', gsrsearch: title, gsrlimit: '1' })
  return thumbnailOf(pages[0])
}

/** The poster's URL; `failed` when a source broke and none of the others had one (so: not a verdict, ask again). */
async function findPoster(title: string): Promise<{ url: string | null; failed: boolean }> {
  const { base, year } = splitYear(title)
  const order = year
    ? [() => wikipediaPoster(title), () => appleTvPoster(base)]
    : [() => appleTvPoster(base), () => wikipediaPoster(title)]
  let failed = false
  for (const look of order) {
    try {
      const url = await look()
      if (url) return { url, failed: false }
    } catch {
      failed = true
    }
  }
  return { url: null, failed }
}

/**
 * Posters for titles nobody has looked up lately: found, copied into our bucket, remembered by title (also
 * "none", for a week). A title whose sources failed is not remembered, so the next save asks again.
 */
async function ensurePosters(titles: string[], until = Infinity): Promise<{ stored: number; none: number; failed: number; deferred: number }> {
  const todo = titles.length ? await rpc<string[]>('screens_to_look_up', { p_titles: titles }) : []
  const result = { stored: 0, none: 0, failed: 0, deferred: 0 }
  for (const title of todo) {
    if (Date.now() > until) {
      result.deferred++
      continue
    }
    try {
      const { url, failed } = await findPoster(title)
      const path = url ? await storeCover(url, 'screens', title.toLowerCase().replace(/\s+/g, ' ')) : null
      if (path) {
        await rpc('store_screen_poster', { p_title: title, p_cover: path })
        result.stored++
      } else if (!failed && !url) {
        await rpc('store_screen_poster', { p_title: title, p_cover: null })
        result.none++
      } else {
        result.failed++
      }
    } catch {
      result.failed++
    }
  }
  return result
}

// --------------------------------------------------------------- backfill

/** A call stops starting new lookups after this long (an Edge Function lives 150 s at the least). */
const BACKFILL_BUDGET_MS = 100_000
const BACKFILL_LIMIT = 40

/**
 * One round of the one-off backfill: the books without a cover search the catalogue for the best hit and keep
 * its cover; the screen titles without a poster get one. `next_offset` and `remaining` tell the caller whether
 * and from where to ask again (README, "Covers: backfill"). `only` is `books` or `screens`: just that half.
 */
async function backfill(options: unknown): Promise<Record<string, unknown>> {
  const o = (options ?? {}) as { limit?: unknown; offset?: unknown; only?: unknown }
  const only = o.only === 'books' || o.only === 'screens' ? o.only : null
  const limit = Math.min(100, Math.max(1, Math.floor(Number(o.limit)) || BACKFILL_LIMIT))
  const offset = Math.max(0, Math.floor(Number(o.offset)) || 0)
  const until = Date.now() + BACKFILL_BUDGET_MS
  const todo = await rpc<{ books: { title: string; author: string | null }[]; books_total: number; screens: string[] }>(
    'covers_todo',
    { p_limit: limit, p_offset: offset },
  )

  const books = { stored: 0, missing: 0, deferred: 0 }
  for (const book of only === 'screens' ? [] : todo.books) {
    if (Date.now() > until) {
      books.deferred++
      continue
    }
    try {
      const q = cleanQuery(`${book.title} ${book.author ?? ''}`)
      const hit = q ? (await search(q)).find((item) => item.cover && sameBook(book.title, item.title)) : undefined
      const path = hit?.cover ? await storeCover(hit.cover, 'books') : null
      if (path && (await rpc<number>('attach_book_cover', { p_title: book.title, p_author: book.author, p_cover: path })) > 0) {
        books.stored++
      } else {
        books.missing++
      }
    } catch {
      books.missing++
    }
  }
  const screens = await ensurePosters(only === 'books' ? [] : todo.screens, until)
  return {
    books: {
      ...books,
      next_offset: offset + books.missing,
      remaining: only === 'screens' ? 0 : Math.max(0, todo.books_total - offset - todo.books.length) + books.deferred,
    },
    screens: { ...screens, remaining: screens.deferred },
  }
}

// ------------------------------------------------------------- the door

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const authorization = req.headers.get('authorization') ?? ''
  if (!authorization) return json(403, { error: 'not_allowed' })

  let failure: Record<string, unknown> = { items: [] }
  try {
    if (req.method === 'GET') {
      if (!(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })
      const url = new URL(req.url).searchParams.get('cover')
      return url ? await cover(url) : json(400, { error: 'bad_request' })
    }
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const body = await req.json().catch(() => null)

    // The backfill is the operator's: the service role key, nothing else. On the hosted project the
    // runtime's SUPABASE_SERVICE_ROLE_KEY is the new secret key (sb_secret_…), while the gateway
    // (verify_jwt) only lets a JWT through as the bearer: so the operator sends the legacy service role
    // JWT as the bearer and the secret key as `apikey`. Either header matching the runtime's key is enough
    // (locally both are the same JWT).
    if (body && typeof body === 'object' && 'backfill' in body) {
      const bearer = authorization.replace(/^Bearer\s+/i, '')
      const apikey = req.headers.get('apikey') ?? ''
      const operator = (await secretsMatch(bearer, serviceKey())) || (apikey !== '' && (await secretsMatch(apikey, serviceKey())))
      if (!operator) return json(403, { error: 'not_allowed' })
      return json(200, await backfill(body.backfill).catch((e) => ({ error: String(e) })))
    }

    if (!(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })
    if (typeof body?.store === 'string') {
      failure = { cover: null }
      // The picked suggestion's cover, kept by us; null when it cannot be (the book is saved without).
      const path = coverHostAllowed(body.store, extraHosts()) ? await storeCover(body.store, 'books').catch(() => null) : null
      return json(200, { cover: path })
    }
    if (body && typeof body === 'object' && 'covers' in body) {
      failure = { covers: [] }
      return await coverBatch(body.covers)
    }
    if (body && 'screens' in body) {
      failure = { stored: 0 }
      return json(200, { stored: (await ensurePosters(cleanScreenTitles(body.screens))).stored })
    }
    if (body && typeof body === 'object' && 'author' in body) {
      const author = cleanQuery(body.author)
      return json(200, { items: author ? await searchAuthors(author) : [] })
    }
    const q = cleanQuery(body?.q)
    if (!q) return json(200, { items: [] })
    if (body?.stream === true) return searchStream(q)
    return json(200, { items: await search(q) })
  } catch {
    // Whatever went wrong stays here; the field keeps working without suggestions.
    if (req.method === 'GET') return json(404, { error: 'not_found' })
    return json(200, failure)
  }
})
