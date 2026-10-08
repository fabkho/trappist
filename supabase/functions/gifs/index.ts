// Edge Function `gifs`: the chat's GIF picker, without the phone ever talking
// to GIPHY (owner's decision; the privacy policy says so).
//
//   POST {action: 'search', q, offset}     12 GIFs for the words (rating PG)
//   POST {action: 'trending', offset}      12 of GIPHY's trending GIFs (cached 10 min)
//   POST {action: 'topic', topic, offset}  12 bookish GIFs: 'booktok' (what the picker
//                                          opens on), 'lesen' or 'buecher', each a blend
//                                          of a few searches (giphy.ts, TOPICS; cached
//                                          10 min); `offset` is the `next` it gave
//        → {items: [{id, width, height}], next}
//   GET  ?preview=<id>                     the preview's bytes (GIPHY's fixed_width,
//                                          WebP), fetched by the function
//   POST {action: 'send', conversation, id}
//        → {path, width, height}: the GIF copied into chat-media, in her
//          folder of that conversation; the app then posts it (send_media)
//
// Only for a signed-in, complete member who is not banned (JWT verified by the
// gateway; gifs_allowed() asked with her token); `send` only into a
// conversation she may write into (chat_media_post_allowed()). GIPHY sees our
// server's address and the search words, never a member, her IP or her token;
// the key never leaves the function.
//
// Environment (README: "Production: enabling GIFs"):
//   GIPHY_API_KEY      GIPHY's key (beta: 100 calls an hour)
//   GIPHY_API_BASE     default https://api.giphy.com (the tests point it at a stub)
//   GIPHY_MEDIA_BASE   default https://media.giphy.com (where previews live when the
//                      search is not remembered; its host is allowed besides *.giphy.com)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  provided by the runtime

import {
  blendPages,
  fallbackPreviewUrl,
  giphyGifUrl,
  giphyUrl,
  isGifId,
  isTopic,
  isUuid,
  looksLikeGif,
  MAX_GIF_BYTES,
  MAX_PREVIEW_BYTES,
  MAX_QUERY,
  mediaHostAllowed,
  pickRendition,
  readPage,
  subjectOf,
  TOPICS,
  topicLimit,
  type GifPage,
  type GiphyGif,
  type Topic,
} from './giphy.ts'

const env = (name: string) => Deno.env.get(name) ?? ''
const apiBase = () => env('GIPHY_API_BASE') || 'https://api.giphy.com'
const mediaBase = () => env('GIPHY_MEDIA_BASE') || 'https://media.giphy.com'
const extraMediaHost = () => {
  try {
    const host = new URL(mediaBase()).hostname
    return /(^|\.)giphy\.com$/.test(host) ? null : host
  } catch {
    return null
  }
}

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

/** A database function as the member herself (PostgREST with her token): the rules decide. */
async function asMember<T>(authorization: string, name: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!res.ok) return null
  return (await res.json()) as T
}

/** Signed in, complete, not banned; remembered for a minute per token (previews come a dozen at a time). */
async function memberAllowed(authorization: string): Promise<boolean> {
  const now = Date.now()
  if ((allowedUntil.get(authorization) ?? 0) > now) return true
  const ok = (await asMember<boolean>(authorization, 'gifs_allowed')) === true
  if (ok) {
    if (allowedUntil.size > 500) allowedUntil.clear()
    allowedUntil.set(authorization, now + 60_000)
  }
  return ok
}

// ------------------------------------------------------------ GIPHY

/** Where each preview lives, from the searches this instance answered. */
const previews = new Map<string, string>()
/** The pages every member sees alike (trending, the topics), by `<feed>:<offset>`, kept a while. */
const shared = new Map<string, { at: number; page: GifPage }>()
const SHARED_MS = 10 * 60_000

function remember(found: Map<string, string>) {
  if (previews.size > 2000) previews.clear()
  for (const [id, url] of found) previews.set(id, url)
}

function cached(key: string): GifPage | null {
  const hit = shared.get(key)
  return hit && Date.now() - hit.at < SHARED_MS ? hit.page : null
}

function keep(key: string, page: GifPage) {
  if (shared.size > 200) shared.clear()
  shared.set(key, { at: Date.now(), page })
}

/** One page from GIPHY, as the picker gets it and where its previews live; null when GIPHY failed. */
async function fetchPage(
  q: string | null,
  offset: number,
  options?: { limit?: number; lang?: string },
): Promise<{ page: GifPage; previews: Map<string, string> } | null> {
  const res = await fetch(giphyUrl(apiBase(), env('GIPHY_API_KEY'), q, offset, options))
  if (!res.ok) return null
  return readPage(await res.json(), offset)
}

async function search(q: string | null, offset: number): Promise<GifPage | null> {
  const key = `trending:${offset}`
  const hit = q ? null : cached(key)
  if (hit) return hit
  const got = await fetchPage(q, offset)
  if (!got) return null
  remember(got.previews)
  if (!q) keep(key, got.page)
  return got.page
}

/** A topic's page: its searches side by side, blended; failed only when every one failed. */
async function topic(name: Topic, offset: number): Promise<GifPage | null> {
  const key = `${name}:${offset}`
  const hit = cached(key)
  if (hit) return hit
  const limit = topicLimit(name)
  const pages = await Promise.all(TOPICS[name].map(({ q, lang }) => fetchPage(q, offset, { limit, lang }).catch(() => null)))
  if (pages.every((p) => p === null)) return null
  const { page, previews: found } = blendPages(pages, offset, limit)
  remember(found)
  // A blend missing a search is shown, but not kept: the next look asks again.
  if (pages.every((p) => p !== null)) keep(key, page)
  return page
}

/** Bytes from GIPHY's media hosts only, up to `max`. */
async function download(url: string, max: number): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!mediaHostAllowed(url, extraMediaHost())) return null
  const res = await fetch(url)
  // A redirect may only land on GIPHY's hosts too.
  if (!res.ok || !res.body || !mediaHostAllowed(res.url || url, extraMediaHost())) return null
  const length = Number(res.headers.get('content-length') ?? '0')
  if (length > max) return null
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > max) return null
  return { bytes, type: res.headers.get('content-type') ?? 'application/octet-stream' }
}

async function preview(id: string): Promise<Response> {
  const url = previews.get(id) ?? fallbackPreviewUrl(mediaBase(), id)
  const got = await download(url, MAX_PREVIEW_BYTES)
  if (!got || !/^image\//.test(got.type)) return json(404, { error: 'not_found' })
  // As octet-stream: supabase-js hands the app a Blob for that (it would read
  // an image/* answer as text); the app sniffs the type from the bytes.
  return new Response(got.bytes, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' },
  })
}

async function send(authorization: string, conversation: string, id: string): Promise<Response> {
  const uid = subjectOf(authorization)
  if (!uid) return json(401, { error: 'not_allowed' })
  if ((await asMember<boolean>(authorization, 'chat_media_post_allowed', { p_conversation: conversation })) !== true) {
    return json(403, { error: 'not_allowed' })
  }

  const res = await fetch(giphyGifUrl(apiBase(), env('GIPHY_API_KEY'), id))
  if (!res.ok) return json(res.status === 404 ? 404 : 502, { error: res.status === 404 ? 'not_found' : 'giphy_unavailable' })
  const body = (await res.json()) as { data?: GiphyGif }
  const rendition = body.data ? pickRendition(body.data) : null
  if (!rendition) return json(422, { error: 'too_large' })
  const got = await download(rendition.url, MAX_GIF_BYTES)
  if (!got || !looksLikeGif(got.bytes)) return json(502, { error: 'giphy_unavailable' })

  // Our copy, in her folder of the conversation; the message points at it.
  const path = `${conversation}/${uid}/${crypto.randomUUID()}.gif`
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const stored = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/chat-media/${path}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'image/gif', 'x-upsert': 'false' },
    body: got.bytes,
  })
  if (!stored.ok) return json(502, { error: 'storage_unavailable' })
  return json(200, { path, width: rendition.width, height: rendition.height })
}

// ------------------------------------------------------------- the door

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const authorization = req.headers.get('authorization') ?? ''
  if (!authorization || !(await memberAllowed(authorization))) return json(403, { error: 'not_allowed' })

  try {
    if (req.method === 'GET') {
      const id = new URL(req.url).searchParams.get('preview')
      return isGifId(id) ? await preview(id) : json(400, { error: 'bad_request' })
    }
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

    const body = await req.json().catch(() => null)
    const offset = Number.isInteger(body?.offset) && body.offset >= 0 && body.offset <= 4999 ? body.offset : 0
    switch (body?.action) {
      case 'trending': {
        const page = await search(null, offset)
        return page ? json(200, page) : json(502, { error: 'giphy_unavailable' })
      }
      case 'topic': {
        if (!isTopic(body.topic)) return json(400, { error: 'bad_request' })
        const page = await topic(body.topic, offset)
        return page ? json(200, page) : json(502, { error: 'giphy_unavailable' })
      }
      case 'search': {
        const q = typeof body.q === 'string' ? body.q.trim().slice(0, MAX_QUERY) : ''
        const page = await search(q || null, offset)
        return page ? json(200, page) : json(502, { error: 'giphy_unavailable' })
      }
      case 'send':
        if (!isUuid(body.conversation) || !isGifId(body.id)) return json(400, { error: 'bad_request' })
        return await send(authorization, body.conversation, body.id)
      default:
        return json(400, { error: 'bad_request' })
    }
  } catch {
    // Whatever went wrong stays here: no URL (it carries the key), no stack.
    return json(500, { error: 'giphy_unavailable' })
  }
})
