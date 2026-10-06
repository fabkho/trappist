// Edge Function `books`: the book search behind every book list of the profile
// (Top 3, Nicht meins, SuB-Leichen), without the phone ever talking to Apple
// or Open Library (the same decision as the GIF search; the privacy policy
// says so).
//
//   POST {q}             → {items: [{title, author, year, cover}]}, at most 8, best first;
//                          an empty list when the sources fail (free typing always works)
//   GET  ?cover=<url>    the cover's bytes, fetched by the function from Apple's
//                        or Open Library's cover hosts only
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
//   SUPABASE_URL, SUPABASE_ANON_KEY  provided by the runtime
//
// Search logic, ranking and de-duplication: catalog.ts (from Libellus).

import {
  appleSearchUrl,
  cleanQuery,
  coverHostAllowed,
  fromApple,
  fromOpenLibrary,
  looksLikeImage,
  MAX_COVER_BYTES,
  mergeBooks,
  normalise,
  openLibrarySearchUrl,
  type BookHit,
  type Candidate,
} from './catalog.ts'

const env = (name: string) => Deno.env.get(name) ?? ''
const appleBase = () => env('BOOKS_APPLE_BASE') || 'https://itunes.apple.com'
const openLibraryBase = () => env('BOOKS_OPENLIBRARY_BASE') || 'https://openlibrary.org'
const coversBase = () => env('BOOKS_COVERS_BASE') || 'https://covers.openlibrary.org'
/** The stub's host, when the tests point the bases at one; real hosts need no exception. */
const extraHosts = () =>
  [appleBase(), openLibraryBase(), coversBase()].flatMap((base) => {
    try {
      const host = new URL(base).hostname
      return /(^|\.)(apple\.com|openlibrary\.org)$/.test(host) ? [] : [host]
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
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

// ------------------------------------------------------------- who asks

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

async function ask(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) })
  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      if (url.startsWith(appleBase())) appleRestingUntil = Date.now() + ms('BOOKS_APPLE_REST_MS', 60_000)
    }
    throw new Error(`answered ${res.status}`)
  }
  return res.json()
}

async function search(q: string): Promise<BookHit[]> {
  const key = normalise(q)
  const remembered = answers.get(key)
  if (remembered && Date.now() - remembered.at < answerMs()) return remembered.items

  const [apple, openlibrary] = await Promise.allSettled([
    Date.now() < appleRestingUntil
      ? Promise.reject(new Error('resting'))
      : ask(appleSearchUrl(appleBase(), q)).then((body) => fromApple(body)),
    ask(openLibrarySearchUrl(openLibraryBase(), q), { 'User-Agent': USER_AGENT }).then((body) =>
      fromOpenLibrary(body, coversBase()),
    ),
  ])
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

// ------------------------------------------------------------- covers

async function cover(url: string): Promise<Response> {
  const hosts = extraHosts()
  if (!coverHostAllowed(url, hosts)) return json(400, { error: 'bad_request' })
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  })
  // Open Library redirects to the Internet Archive; wherever it lands must be a cover host too.
  if (!res.ok || !res.body || !coverHostAllowed(res.url || url, hosts)) return json(404, { error: 'not_found' })
  if (Number(res.headers.get('content-length') ?? '0') > MAX_COVER_BYTES) return json(404, { error: 'not_found' })
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX_COVER_BYTES || !looksLikeImage(bytes)) return json(404, { error: 'not_found' })
  // As octet-stream: supabase-js hands the app a Blob for that; the app sniffs the type.
  return new Response(bytes, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=86400' },
  })
}

// ------------------------------------------------------------- the door

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const authorization = req.headers.get('authorization') ?? ''
  if (!authorization || !(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url).searchParams.get('cover')
      return url ? await cover(url) : json(400, { error: 'bad_request' })
    }
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const body = await req.json().catch(() => null)
    const q = cleanQuery(body?.q)
    if (!q) return json(200, { items: [] })
    return json(200, { items: await search(q) })
  } catch {
    // Whatever went wrong stays here; the field keeps working without suggestions.
    return req.method === 'GET' ? json(404, { error: 'not_found' }) : json(200, { items: [] })
  }
})
