// Edge Function `screens`: the series and film search behind „Lieblings-Serien & Filme“, with TMDB
// (themoviedb.org) as the source, without the phone ever talking to TMDB (as `books` does for covers; the
// privacy policy says so).
//
//   POST {q}                 → {items: [{tmdb_id, kind: movie|tv, title, year, poster}]}, at most 8, in
//                              TMDB's order (/search/multi, language de-DE, en-US when German has nothing);
//                              `poster` is TMDB's path, null for none; an empty list when TMDB fails
//                              (typing a title as it is always works)
//   GET  ?poster=/x.jpg&size=w154
//                            the picture's bytes (w92, w154 or w342), fetched by the function from TMDB's
//                            image host only
//   POST {posters: [path], size?}
//                            the posters of a whole suggestion list in one call (at most 8) → {posters: [base64 |
//                            null, …]} in the order asked: one invocation instead of one per poster
//                            (web/AGENTS.md, "Edge Function calls"). GET stays for older apps
//   POST {store: "/x.jpg"}   the poster of a picked suggestion (w342), kept once in our bucket `covers` →
//                            {poster: "screens/<hash>.jpg"} (null when it could not be kept); the app passes
//                            the path on to set_screens()
//   POST {backfill: {limit?, offset?}}
//                            SERVICE ROLE ONLY: gives the titles typed as free text (no TMDB entry) the entry
//                            that is meant (the same title, the year of "(2005)" if given), its kind, year and
//                            poster; see README "Serien & Filme: backfill"
//   POST {refresh: {limit?}} SERVICE ROLE ONLY, or with `x-refresh-secret` (the database's monthly job, no JWT):
//                            TMDB's terms allow no cache older than six months, so entries last looked at 150
//                            days ago are asked for again (title, year, poster); an entry TMDB no longer has
//                            loses its TMDB data and stays a typed title (README "Production: refreshing TMDB")
//
// Only for a signed-in member with a profile who is not banned (the token is checked by books_allowed(), asked
// with her token: the wizard uses it before her profile is complete).
//
// Environment (README: "Serien & Filme (TMDB)"):
//   TMDB_TOKEN             TMDB's v4 „API Read Access Token“ (a function secret; never in the app)
//   TMDB_BASE              default https://api.themoviedb.org (the tests point it at a stub)
//   TMDB_IMAGE_BASE        default https://image.tmdb.org (likewise)
//   TMDB_ANSWER_MS         how long an answer is remembered, default 600000 (10 min)
//   SCREENS_REFRESH_SECRET the shared secret of the monthly refresh (Vault's screens_refresh_secret; README)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  provided by the runtime
//
// Pure parts, ranking and parsing: tmdb.ts. The cover helpers (names, image types) are books/covers.ts.

import { imageExtension, MIME, nameHash, previewAnswer, previewRequest, secretsMatch, storedPath } from '../books/covers.ts'
import { looksLikeImage } from '../books/catalog.ts'
import {
  candidateOf,
  cleanQuery,
  detailUrl,
  fromSearch,
  imageUrl,
  isPosterPath,
  isSize,
  LANGUAGES,
  MAX_POSTER_BYTES,
  pickBackfillHit,
  posterNameFrom,
  publicHit,
  REFRESH_AFTER_DAYS,
  searchUrl,
  STORED_SIZE,
  type Candidate,
  type ScreenKind,
} from './tmdb.ts'

const env = (name: string) => Deno.env.get(name) ?? ''
const apiBase = () => env('TMDB_BASE') || 'https://api.themoviedb.org'
const imageBase = () => env('TMDB_IMAGE_BASE') || 'https://image.tmdb.org'
/** A source that has not answered by then is left out of this answer. */
const SOURCE_TIMEOUT_MS = 4000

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

/** Signed in, a profile, not banned; remembered for a minute per token (posters come several at a time). */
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

// -------------------------------------------------------------- TMDB

/** TMDB's JSON for a URL; null when it answers anything but 200 (a 404 is asked for with `gone`). */
async function ask(url: string, gone?: { value: boolean }): Promise<unknown | null> {
  const token = env('TMDB_TOKEN')
  if (!token) throw new Error('no TMDB_TOKEN')
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  })
  if (res.status === 404 && gone) gone.value = true
  if (!res.ok) {
    await res.body?.cancel()
    return null
  }
  return res.json()
}

const answers = new Map<string, { at: number; items: Candidate[] }>()
const answerMs = () => {
  const n = Number(env('TMDB_ANSWER_MS'))
  return env('TMDB_ANSWER_MS') !== '' && Number.isFinite(n) && n >= 0 ? n : 10 * 60_000
}

/** German first; English when German has nothing or fails. A full answer is remembered for ten minutes. */
async function search(q: string): Promise<Candidate[]> {
  const key = q.toLowerCase()
  const remembered = answers.get(key)
  if (remembered && Date.now() - remembered.at < answerMs()) return remembered.items
  let items: Candidate[] = []
  let failed = false
  for (const language of LANGUAGES) {
    try {
      items = fromSearch(await ask(searchUrl(apiBase(), q, language)))
    } catch {
      failed = true
      items = []
    }
    if (items.length) break
  }
  // An empty answer may be a source that failed: it is asked again next time.
  if (items.length && !failed) {
    if (answers.size > 500) answers.clear()
    answers.set(key, { at: Date.now(), items })
  }
  return items
}

// ------------------------------------------------------------ posters

/** The bytes of a poster at one of TMDB's sizes; null when TMDB has none or it is no image. */
async function fetchPoster(size: Parameters<typeof imageUrl>[1], path: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const res = await fetch(imageUrl(imageBase(), size, path), { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) })
  if (!res.ok || !res.body) {
    await res.body?.cancel()
    return null
  }
  if (Number(res.headers.get('content-length') ?? '0') > MAX_POSTER_BYTES) return null
  const bytes = new Uint8Array(await res.arrayBuffer())
  return bytes.length <= MAX_POSTER_BYTES && looksLikeImage(bytes) ? bytes : null
}

async function poster(path: string, size: string): Promise<Response> {
  if (!isPosterPath(path) || !isSize(size)) return json(400, { error: 'bad_request' })
  const bytes = await fetchPoster(size, path)
  if (!bytes) return json(404, { error: 'not_found' })
  // As octet-stream: supabase-js hands the app a Blob for that; the app sniffs the type.
  return new Response(bytes, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=86400' },
  })
}

/**
 * The posters of a whole suggestion list in one call (`{posters: [path, …], size?}`, at most 8): the answer is
 * `{posters: [base64 | null, …]}` in the order asked. One invocation instead of one per poster (web/AGENTS.md, "Edge Function calls").
 */
async function posterBatch(paths: unknown, size: unknown): Promise<Response> {
  const wanted = typeof size === 'string' && isSize(size) ? size : 'w154'
  const images = await Promise.all(
    previewRequest(paths).map((path) => (isPosterPath(path) ? fetchPoster(wanted, path).catch(() => null) : null)),
  )
  return json(200, { posters: previewAnswer(images) })
}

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
 * Keeps our own copy of a poster in the bucket `covers` (`screens/<hash>.jpg`), named after TMDB's path so the
 * same picture is one file however often it is picked. The path to save with the title, or null when TMDB
 * gave no image the bucket takes.
 */
async function storePoster(path: string): Promise<string | null> {
  const bytes = await fetchPoster(STORED_SIZE, path)
  const ext = bytes ? imageExtension(bytes) : null
  if (!bytes || !ext) return null
  const name = storedPath('screens', await nameHash(posterNameFrom(path)), ext)
  const key = serviceKey()
  const res = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/covers/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': MIME[ext], 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' },
    body: bytes,
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`storage: ${res.status} ${await res.text()}`)
  await res.body?.cancel()
  return name
}

// --------------------------------------------------------- the operator

/** A call stops starting new lookups after this long (an Edge Function lives 150 s at the least). */
const BUDGET_MS = 100_000
const LIMIT = 40
const limitOf = (value: unknown) => Math.min(100, Math.max(1, Math.floor(Number(value)) || LIMIT))

/**
 * One round of the backfill: the typed titles of the profiles (no TMDB entry yet) are searched like a member's
 * typing and take the entry whose title is the same (tmdb.ts, pickBackfillHit). `next_offset` and `remaining`
 * tell the caller whether and from where to ask again; titles that match nothing stay typed and are skipped.
 */
async function backfill(options: unknown): Promise<Record<string, unknown>> {
  const o = (options ?? {}) as { limit?: unknown; offset?: unknown }
  const limit = limitOf(o.limit)
  const offset = Math.max(0, Math.floor(Number(o.offset)) || 0)
  const until = Date.now() + BUDGET_MS
  const todo = await rpc<{ screens: string[]; total: number }>('screens_todo', { p_limit: limit, p_offset: offset })
  const result = { attached: 0, missing: 0, deferred: 0 }
  for (const typed of todo.screens) {
    if (Date.now() > until) {
      result.deferred++
      continue
    }
    try {
      const q = cleanQuery(typed.replace(/\s*\(\d{4}\)\s*$/, ''))
      const hit = q ? pickBackfillHit(typed, await search(q)) : null
      if (!hit) {
        result.missing++
        continue
      }
      const path = hit.poster ? await storePoster(hit.poster).catch(() => null) : null
      const rows = await rpc<number>('attach_screen_tmdb', {
        p_title: typed, p_kind: hit.kind, p_tmdb_id: hit.tmdb_id, p_year: hit.year, p_name: hit.title, p_poster: path,
      })
      if (rows > 0) result.attached++
      else result.missing++
    } catch {
      result.missing++
    }
  }
  return {
    screens: {
      ...result,
      next_offset: offset + result.missing,
      remaining: Math.max(0, todo.total - offset - todo.screens.length) + result.deferred,
    },
  }
}

/** One TMDB entry as it is now, in German or else English; `gone` is true when TMDB has no such entry. */
async function entry(kind: ScreenKind, id: number): Promise<{ hit: Candidate | null; gone: boolean }> {
  for (const language of LANGUAGES) {
    const gone = { value: false }
    const hit = candidateOf(await ask(detailUrl(apiBase(), kind, id, language), gone), kind)
    if (hit) return { hit, gone: false }
    if (gone.value) return { hit: null, gone: true }
  }
  return { hit: null, gone: false }
}

/**
 * One round of the refresh (TMDB's six months): the entries last looked at `REFRESH_AFTER_DAYS` ago are asked
 * for again. A failure leaves the entry as it is (asked again next round).
 */
async function refresh(options: unknown): Promise<Record<string, unknown>> {
  const limit = limitOf((options as { limit?: unknown } | null)?.limit)
  const until = Date.now() + BUDGET_MS
  const todo = await rpc<{ entries: { kind: ScreenKind; tmdb_id: number }[]; total: number }>('screens_to_refresh', {
    p_limit: limit, p_days: REFRESH_AFTER_DAYS,
  })
  const result = { refreshed: 0, gone: 0, failed: 0, deferred: 0 }
  for (const { kind, tmdb_id } of todo.entries) {
    if (Date.now() > until) {
      result.deferred++
      continue
    }
    try {
      const { hit, gone } = await entry(kind, tmdb_id)
      if (gone) {
        await rpc('forget_screen_tmdb', { p_kind: kind, p_tmdb_id: tmdb_id })
        result.gone++
      } else if (hit) {
        const path = hit.poster ? await storePoster(hit.poster).catch(() => null) : null
        await rpc('refresh_screen_tmdb', { p_kind: kind, p_tmdb_id: tmdb_id, p_title: hit.title, p_year: hit.year, p_poster: path })
        result.refreshed++
      } else {
        result.failed++
      }
    } catch {
      result.failed++
    }
  }
  return { entries: { ...result, remaining: Math.max(0, todo.total - todo.entries.length) + result.deferred } }
}

// ------------------------------------------------------------- the door

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const authorization = req.headers.get('authorization') ?? ''

  let failure: Record<string, unknown> = { items: [] }
  try {
    if (req.method === 'GET') {
      if (!authorization || !(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })
      const params = new URL(req.url).searchParams
      const path = params.get('poster')
      return path ? await poster(path, params.get('size') ?? 'w154') : json(400, { error: 'bad_request' })
    }
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const body = await req.json().catch(() => null)

    // The backfill and the refresh are the operator's: the service role key, nothing else; the monthly refresh
    // is the database's (pg_cron, screens_refresh_kick()), which has no JWT: it sends the shared secret in
    // `x-refresh-secret` (SCREENS_REFRESH_SECRET), the same check as chat-media-sweep's. verify_jwt is off for
    // this function (supabase/config.toml), so the checks here are the only ones. On the hosted project the
    // runtime's SUPABASE_SERVICE_ROLE_KEY is the new secret key (sb_secret_…): the operator sends the legacy
    // service role JWT as the bearer and the secret key as `apikey`; either header matching the runtime's key is
    // enough (locally both are the same JWT).
    if (body && typeof body === 'object' && ('backfill' in body || 'refresh' in body)) {
      const scheduled = !('backfill' in body) && (await secretsMatch(req.headers.get('x-refresh-secret') ?? '', env('SCREENS_REFRESH_SECRET')))
      if (!scheduled) {
        const bearer = authorization.replace(/^Bearer\s+/i, '')
        const apikey = req.headers.get('apikey') ?? ''
        const operator = (await secretsMatch(bearer, serviceKey())) || (apikey !== '' && (await secretsMatch(apikey, serviceKey())))
        if (!operator) return json(403, { error: 'not_allowed' })
      }
      const work = 'backfill' in body ? backfill(body.backfill) : refresh(body.refresh)
      return json(200, await work.catch((e) => ({ error: String(e) })))
    }

    if (!authorization || !(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })
    if (typeof body?.store === 'string') {
      failure = { poster: null }
      // The picked suggestion's poster, kept by us; null when it cannot be (the title is saved without).
      const path = isPosterPath(body.store) ? await storePoster(body.store).catch(() => null) : null
      return json(200, { poster: path })
    }
    if (body && typeof body === 'object' && 'posters' in body) {
      failure = { posters: [] }
      return await posterBatch(body.posters, body.size)
    }
    const q = cleanQuery(body?.q)
    if (!q) return json(200, { items: [] })
    return json(200, { items: (await search(q)).map(publicHit) })
  } catch {
    // Whatever went wrong stays here; the field keeps working without suggestions.
    if (req.method === 'GET') return json(404, { error: 'not_found' })
    return json(200, failure)
  }
})
