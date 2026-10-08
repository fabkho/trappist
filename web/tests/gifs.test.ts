import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import {
  blendPages,
  fallbackPreviewUrl,
  giphyUrl,
  isTopic,
  looksLikeGif,
  mediaHostAllowed,
  PAGE_SIZE,
  pickRendition,
  readPage,
  subjectOf,
  topicLimit,
  TOPICS,
} from '../../supabase/functions/gifs/giphy'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql, stack } from './support/stack'

/**
 * The Edge Function `gifs` (the chat's GIF picker) and what it makes of GIPHY.
 * The pure parts run anywhere; the function itself runs against a GIPHY stub
 * on this machine (the function reaches it as host.docker.internal), served
 * with the local secrets (README, "GIFs locally"):
 *   supabase functions serve --env-file /tmp/trappist-media-local-secrets
 * with GIPHY_API_KEY, GIPHY_API_BASE and GIPHY_MEDIA_BASE pointing at the stub
 * (its port is read from that file). Without it, that part is skipped and says why.
 */

// A real 1 × 1 GIF.
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

describe('what the function makes of GIPHY', () => {
  it('asks for a dozen, rated PG, in German; trending without words', () => {
    const search = new URL(giphyUrl('https://api.giphy.com/', 'KEY', 'Freude', 24))
    expect(search.pathname).toBe('/v1/gifs/search')
    expect(Object.fromEntries(search.searchParams)).toEqual({
      api_key: 'KEY',
      limit: String(PAGE_SIZE),
      offset: '24',
      rating: 'pg',
      q: 'Freude',
      lang: 'de',
    })
    expect(new URL(giphyUrl('https://api.giphy.com', 'KEY', null, 0)).pathname).toBe('/v1/gifs/trending')
  })

  it('opens on bookish topics: each a few searches in their own language, sharing a dozen', () => {
    expect(Object.keys(TOPICS)).toEqual(['booktok', 'lesen', 'buecher'])
    expect(TOPICS.booktok.map((s) => s.q)).toContain('booktok')
    expect(isTopic('booktok')).toBe(true)
    expect(isTopic('trending')).toBe(false)
    expect(isTopic('toString')).toBe(false)
    for (const topic of ['booktok', 'lesen', 'buecher'] as const) {
      expect(topicLimit(topic) * TOPICS[topic].length).toBeGreaterThanOrEqual(PAGE_SIZE)
    }
    const url = new URL(giphyUrl('https://api.giphy.com', 'KEY', 'booktok', 4, { limit: 4, lang: 'en' }))
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'booktok', limit: '4', offset: '4', lang: 'en', rating: 'pg' })
  })

  it("blends a topic's searches in turns, each GIF once, with more while any search has more", () => {
    const page = (ids: string[], next: number | null) => ({
      page: { items: ids.map((id) => ({ id, width: 200, height: 150 })), next },
      previews: new Map(ids.map((id) => [id, `https://media.giphy.com/media/${id}/200w.webp`])),
    })
    const blended = blendPages([page(['a1', 'a2'], 8), null, page(['c1', 'a2', 'c3'], null)], 4, 4)
    expect(blended.page.items.map((g) => g.id)).toEqual(['a1', 'c1', 'a2', 'c3'])
    expect(blended.page.next).toBe(8)
    expect(blended.previews.get('c3')).toBe('https://media.giphy.com/media/c3/200w.webp')
    expect(blendPages([page(['a1'], null), page(['b1'], null)], 0, 6).page.next).toBeNull()
  })

  it('hands the picker ids and sizes only, and remembers the previews itself', () => {
    const { page, previews } = readPage(
      {
        data: [
          { id: 'abc123', images: { fixed_width: { url: 'https://media1.giphy.com/media/abc123/200w.gif', webp: 'https://media1.giphy.com/media/abc123/200w.webp', width: '200', height: '150' } } },
          { id: 'bad id!', images: { fixed_width: { url: 'x', width: '1', height: '1' } } },
          { id: 'nosize', images: {} },
        ],
        pagination: { offset: 0, count: 3, total_count: 40 },
      },
      0,
    )
    expect(page).toEqual({ items: [{ id: 'abc123', width: 200, height: 150 }], next: 3 })
    expect(JSON.stringify(page)).not.toContain('giphy.com')
    expect(previews.get('abc123')).toBe('https://media1.giphy.com/media/abc123/200w.webp')
    expect(readPage({ data: [], pagination: { count: 0, total_count: 0 } }, 0).page.next).toBeNull()
  })

  it('stores the downsized GIF, or fixed_width when that is too big', () => {
    expect(
      pickRendition({
        images: {
          downsized: { url: 'https://media.giphy.com/d.gif', width: '480', height: '270', size: '900000' },
          fixed_width: { url: 'https://media.giphy.com/f.gif', width: '200', height: '113', size: '200000' },
        },
      }),
    ).toEqual({ url: 'https://media.giphy.com/d.gif', width: 480, height: 270 })
    expect(
      pickRendition({
        images: {
          downsized: { url: 'https://media.giphy.com/d.gif', width: '480', height: '270', size: '3000000' },
          fixed_width: { url: 'https://media.giphy.com/f.gif', width: '200', height: '113', size: '200000' },
        },
      }),
    ).toEqual({ url: 'https://media.giphy.com/f.gif', width: 200, height: 113 })
    expect(pickRendition({ images: {} })).toBeNull()
  })

  it('fetches only from GIPHY (and the test stub)', () => {
    expect(mediaHostAllowed('https://media2.giphy.com/media/x/200w.webp', null)).toBe(true)
    expect(mediaHostAllowed('https://i.giphy.com/x.webp', null)).toBe(true)
    expect(mediaHostAllowed('http://media.giphy.com/x', null)).toBe(false)
    expect(mediaHostAllowed('https://evil.example/giphy.com', null)).toBe(false)
    expect(mediaHostAllowed('https://notgiphy.com/x', null)).toBe(false)
    expect(mediaHostAllowed('http://host.docker.internal:1/x', 'host.docker.internal')).toBe(true)
    expect(fallbackPreviewUrl('https://media.giphy.com/', 'abc')).toBe('https://media.giphy.com/media/abc/200w.webp')
    expect(looksLikeGif(GIF)).toBe(true)
    expect(looksLikeGif(new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 0, 0]))).toBe(false)
  })

  it('reads the member from her token', () => {
    const payload = Buffer.from(JSON.stringify({ sub: '0b8a7b0c-1111-4222-8333-444455556666' })).toString('base64url')
    expect(subjectOf(`Bearer x.${payload}.y`)).toBe('0b8a7b0c-1111-4222-8333-444455556666')
    expect(subjectOf('Bearer nonsense')).toBeNull()
  })
})

// --------------------------------------------------------------- served

const SECRETS_FILE = process.env.MEDIA_LOCAL_SECRETS || '/tmp/trappist-media-local-secrets'
const secrets: Record<string, string> = existsSync(SECRETS_FILE)
  ? Object.fromEntries(
      readFileSync(SECRETS_FILE, 'utf8')
        .split('\n')
        .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => m !== null)
        .map((m) => [m[1]!, m[2]!]),
    )
  : {}
const KEY = secrets.GIPHY_API_KEY ?? ''
const STUB_PORT = Number(new URL(secrets.GIPHY_API_BASE || 'http://x:0').port || 0)

const served = await fetch(`${stack.url}/functions/v1/gifs`, { method: 'OPTIONS' })
  .then((r) => r.status === 204 || r.status === 401)
  .catch(() => false)
const ready = served && KEY !== '' && STUB_PORT > 0
if (!ready) {
  console.warn(
    `gifs: the function part is skipped (served: ${served}, secrets in ${SECRETS_FILE}: ${KEY !== ''}). ` +
      'Run `supabase functions serve --env-file /tmp/trappist-media-local-secrets` (README).',
  )
}

/** What the stub was asked, path and query (the key included: it must arrive there, and only there). */
const asked: Array<{ path: string; query: Record<string, string>; headers: IncomingMessage['headers'] }> = []
let stub: Server

function giphyGif(id: string) {
  const base = `http://host.docker.internal:${STUB_PORT}/media/${id}`
  return {
    id,
    images: {
      fixed_width: { url: `${base}/200w.gif`, webp: `${base}/200w.webp`, width: '200', height: '150' },
      downsized: { url: `${base}/giphy-downsized.gif`, width: '240', height: '180', size: String(GIF.length) },
    },
  }
}

describe.skipIf(!ready)('the function, against a GIPHY stub', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let conversation: string

  beforeAll(async () => {
    stub = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://stub')
      asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers })
      if (url.pathname.startsWith('/media/')) {
        res.writeHead(200, { 'Content-Type': 'image/gif', 'Content-Length': GIF.length })
        res.end(GIF)
        return
      }
      if (url.searchParams.get('api_key') !== KEY) {
        res.writeHead(401).end()
        return
      }
      const single = url.pathname.match(/^\/v1\/gifs\/([A-Za-z0-9]+)$/)
      if (single && single[1] !== 'search' && single[1] !== 'trending') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ data: giphyGif(single[1]!) }))
        return
      }
      const q = url.searchParams.get('q') ?? 'trend'
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          data: [giphyGif(`${q.replace(/\W/g, '')}1`), giphyGif(`${q.replace(/\W/g, '')}2`)],
          pagination: { offset: 0, count: 2, total_count: 30 },
        }),
      )
    })
    await new Promise<void>((resolve) => stub.listen(STUB_PORT, '0.0.0.0', resolve))

    ida = await signUpMember('Ida Gif')
    berit = await signUpMember('Berit Gif')
    nora = await signUpMember('Nora Gif')
    for (const m of [ida, berit, nora]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => stub?.close(() => resolve()))
  })

  it('answers nobody who is not signed in', async () => {
    const res = await fetch(`${stack.url}/functions/v1/gifs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: stack.anonKey },
      body: JSON.stringify({ action: 'trending' }),
    })
    expect([401, 403]).toContain(res.status)
  })

  it('searches with the words only: rated PG, our key, nothing of her', async () => {
    asked.length = 0
    const result = await createChat(ida.client).gifs('Freude')
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      items: [
        { id: 'Freude1', width: 200, height: 150 },
        { id: 'Freude2', width: 200, height: 150 },
      ],
      next: 2,
    })
    const call = asked.find((a) => a.path === '/v1/gifs/search')!
    expect(call.query).toMatchObject({ q: 'Freude', rating: 'pg', limit: '12', api_key: KEY })
    // Nothing of the member reaches GIPHY: no token, no address of hers.
    expect(JSON.stringify(call.headers)).not.toContain(ida.id)
    expect(call.headers.authorization).toBeUndefined()
    expect(call.headers['x-forwarded-for']).toBeUndefined()
    // And the key never reaches the app.
    expect(JSON.stringify(result.data)).not.toContain(KEY)
  })

  it('keeps trending a while: a second look does not ask GIPHY again', async () => {
    asked.length = 0
    expect((await createChat(ida.client).gifs('')).error).toBeNull()
    expect((await createChat(berit.client).gifs('')).error).toBeNull()
    expect(asked.filter((a) => a.path === '/v1/gifs/trending').length).toBeLessThanOrEqual(1)
  })

  it('blends a bookish topic from its searches, and keeps it a while', async () => {
    asked.length = 0
    const result = await createChat(ida.client).gifs('', 0, 'booktok')
    expect(result.error).toBeNull()
    const searches = asked.filter((a) => a.path === '/v1/gifs/search')
    expect(searches.map((a) => a.query.q)).toEqual(TOPICS.booktok.map((t) => t.q))
    expect(searches[0]!.query).toMatchObject({ rating: 'pg', limit: String(topicLimit('booktok')), lang: 'en' })
    expect(result.data!.items.map((g) => g.id)).toEqual(['booktok1', 'bookworm1', 'booklover1', 'booktok2', 'bookworm2', 'booklover2'])
    expect(result.data!.next).toBe(topicLimit('booktok'))
    asked.length = 0
    expect((await createChat(berit.client).gifs('', 0, 'booktok')).error).toBeNull()
    expect(asked.filter((a) => a.path === '/v1/gifs/search')).toHaveLength(0)
  })

  it('streams a preview through itself', async () => {
    await createChat(ida.client).gifs('Katze')
    const preview = await createChat(ida.client).gifPreview('Katze1')
    expect(preview.error).toBeNull()
    expect(preview.data!.type).toBe('image/gif')
    expect(Buffer.from(await preview.data!.arrayBuffer())).toEqual(GIF)
  })

  it('copies a chosen GIF into her folder of the conversation; the other member reads our copy', async () => {
    const stored = await createChat(ida.client).storeGif(conversation, 'Freude1')
    expect(stored.error).toBeNull()
    expect(stored.data).toMatchObject({ width: 240, height: 180 })
    expect(stored.data!.path).toMatch(new RegExp(`^${conversation}/${ida.id}/[0-9a-f-]{36}\\.gif$`))
    const [object] = await sql<{ mime: string }>(
      `select metadata ->> 'mimetype' as mime from storage.objects where bucket_id = 'chat-media' and name = $1`,
      [stored.data!.path],
    )
    expect(object?.mime).toBe('image/gif')

    const sent = await createChat(ida.client).sendMedia(conversation, { kind: 'gif', ...stored.data! }, crypto.randomUUID())
    expect(sent.data?.media).toMatchObject({ kind: 'gif', path: stored.data!.path })
    const url = (await createChat(berit.client).mediaUrls([stored.data!.path])).data![stored.data!.path]!
    expect(new URL(url).host).toBe(new URL(stack.url).host)
    expect(Buffer.from(await (await fetch(url)).arrayBuffer())).toEqual(GIF)
  })

  it('stores nothing for somebody outside the conversation', async () => {
    const stored = await createChat(nora.client).storeGif(conversation, 'Freude1')
    expect(stored.error).toBe('GIFs kannst du gerade nicht verschicken.')
  })
})
