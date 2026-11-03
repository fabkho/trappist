import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import {
  createKlipy,
  customerIdFor,
  GIF_FEEDS,
  KLIPY_MEDIA_HOST,
  latestRequest,
  klipyShareUrl,
  klipyUrl,
  PAGE_SIZE,
  toGif,
  toPage,
  TOPIC_QUERIES,
} from '@/data/klipy'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember } from './support/member'
import { sql } from './support/stack'

/**
 * The chat's GIF picker and KLIPY (#68). The picker's calls are KLIPY's, made by the phone
 * itself; nothing here reaches KLIPY: the answers are recorded ones (fixtures/klipy-*.json,
 * a search for "booktok" and trending, as the API sent them with `format_filter=webp`, the
 * long `blur_preview` left out), the calls a fake `fetch`. Posting a GIF (`send_gif`) runs
 * against the local stack, as the other chat tests do.
 */

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const SEARCH = fixture('klipy-search.json')
const TRENDING = fixture('klipy-trending.json')
const KEY = 'test-app-key'

describe('what KLIPY answers', () => {
  it('reads a search page: the preview, the sent rendition, KLIPY\'s order, the next page', () => {
    const page = toPage(SEARCH)!
    expect(page.items).toHaveLength(SEARCH.data.data.length)
    expect(page.items.map((g) => g.id)).toEqual(SEARCH.data.data.map((g: { slug: string }) => g.slug))
    const first = page.items[0]!
    const raw = SEARCH.data.data[0].file
    expect(first).toMatchObject({
      preview: raw.sm.webp.url,
      width: raw.sm.webp.width,
      height: raw.sm.webp.height,
      url: raw.md.webp.url,
      sentWidth: raw.md.webp.width,
      sentHeight: raw.md.webp.height,
    })
    expect(page.next).toBe(2)
    expect(toPage(TRENDING)!.items.length).toBeGreaterThan(0)
  })

  it('uses KLIPY\'s URLs as they are, and only from KLIPY\'s media hosts', () => {
    for (const gif of [...toPage(SEARCH)!.items, ...toPage(TRENDING)!.items]) {
      expect(gif.preview).toMatch(KLIPY_MEDIA_HOST)
      expect(gif.url).toMatch(KLIPY_MEDIA_HOST)
    }
    const rendition = (url: string) => ({ slug: 'x', file: { sm: { webp: { url, width: 10, height: 10 } } } })
    expect(toGif(rendition('https://static1.klipy.com/a.webp'))).not.toBeNull()
    expect(toGif(rendition('https://evil.example/a.webp'))).toBeNull()
    expect(toGif(rendition('https://static.klipy.com.evil.example/a.webp'))).toBeNull()
    expect(toGif(rendition('http://static.klipy.com/a.webp'))).toBeNull()
  })

  it('falls back to the sizes that exist, and drops a result with no usable WebP or no slug', () => {
    const only = (size: string) => ({ slug: 's', file: { [size]: { webp: { url: `https://static.klipy.com/${size}.webp`, width: 5, height: 4 } } } })
    expect(toGif(only('hd'))).toMatchObject({ preview: 'https://static.klipy.com/hd.webp', url: 'https://static.klipy.com/hd.webp' })
    expect(toGif({ slug: 's', file: { sm: { gif: { url: 'https://static.klipy.com/a.gif', width: 5, height: 4 } } } })).toBeNull()
    expect(toGif({ file: only('sm').file })).toBeNull()
    expect(toGif({ slug: 's', file: { sm: { webp: { url: 'https://static.klipy.com/a.webp', width: 0, height: 4 } } } })).toBeNull()
    expect(toGif(null)).toBeNull()
  })

  it('knows the last page, an empty answer, and a body that is none', () => {
    expect(toPage({ ...SEARCH, data: { ...SEARCH.data, has_next: false } })!.next).toBeNull()
    expect(toPage({ result: true, data: { data: [], current_page: 1, per_page: 12, has_next: false } })).toEqual({ items: [], next: null })
    expect(toPage({ result: false })).toBeNull()
    expect(toPage('<html>')).toBeNull()
    expect(toPage(null)).toBeNull()
  })
})

describe('what the picker asks KLIPY', () => {
  it('searches with the key in the path, German, the strictest filter, only WebP', () => {
    const url = new URL(klipyUrl(KEY, 'Freude', 2, null))
    expect(url.origin).toBe('https://api.klipy.com')
    expect(url.pathname).toBe(`/api/v1/${KEY}/gifs/search`)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Freude',
      page: '2',
      per_page: String(PAGE_SIZE),
      locale: 'de',
      content_filter: 'high',
      format_filter: 'webp',
    })
  })

  it('asks for trending without words, and sends an opaque customer id only when it has one', () => {
    const url = new URL(klipyUrl(KEY, null, 1, 'abc123'))
    expect(url.pathname).toBe(`/api/v1/${KEY}/gifs/trending`)
    expect(url.searchParams.get('q')).toBeNull()
    expect(url.searchParams.get('content_filter')).toBe('high')
    expect(url.searchParams.get('customer_id')).toBe('abc123')
    expect(new URL(klipyUrl(KEY, null, 1, null)).searchParams.has('customer_id')).toBe(false)
    expect(new URL(klipyUrl(KEY, 'x', 0.4, null)).searchParams.get('page')).toBe('1')
    expect(klipyUrl('a/b', 'x', 1, null)).toContain('/api/v1/a%2Fb/gifs/search')
  })

  it('makes the customer id an opaque, stable hash of the member id', async () => {
    const id = '0b8a7b0c-1111-4222-8333-444455556666'
    const hash = await customerIdFor(id)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(id)
    expect(await customerIdFor(id)).toBe(hash)
    expect(await customerIdFor('0b8a7b0c-1111-4222-8333-444455556667')).not.toBe(hash)
  })

  it('keeps every member\'s customer id as it always was (KLIPY ranks by it)', async () => {
    // Known answer: sha256 of "bookretreats-klipy:<member id>", computed independently of this code.
    expect(await customerIdFor('0b8a7b0c-1111-4222-8333-444455556666')).toBe('686ce5dd5866c7d5d47e3706f78dce108027aac135eb9af9d138750c5a7048bb')
  })

  it('has the feeds the picker shows: three topics, each one search, and KLIPY\'s trending', () => {
    expect(GIF_FEEDS).toEqual(['booktok', 'lesen', 'buecher', 'trending'])
    expect(TOPIC_QUERIES).toEqual({ booktok: 'booktok', lesen: 'reading', buecher: 'books' })
  })
})

describe('the calls', () => {
  function fake(body: unknown = SEARCH, status = 200) {
    const calls: Array<{ url: URL; init?: RequestInit }> = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: new URL(String(input)), init })
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    return { calls, fetchImpl }
  }

  it('searches her words in KLIPY\'s order, trimmed and cut at 50 characters', async () => {
    const { calls, fetchImpl } = fake()
    const klipy = createKlipy({ key: KEY, fetchImpl })
    const result = await klipy.gifs('  Freude  ', 1, 'lesen')
    expect(result.error).toBeNull()
    expect(result.data!.items.map((g) => g.id)).toEqual(toPage(SEARCH)!.items.map((g) => g.id))
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url.searchParams.get('q')).toBe('Freude')
    await klipy.gifs('x'.repeat(80))
    expect(calls[1]!.url.searchParams.get('q')).toHaveLength(50)
  })

  it('shows a topic as one search, and trending as trending', async () => {
    const { calls, fetchImpl } = fake()
    const klipy = createKlipy({ key: KEY, fetchImpl })
    await klipy.gifs('', 1, 'booktok')
    await klipy.gifs('', 2, 'buecher')
    await klipy.gifs('', 1, 'trending')
    expect(calls.map((c) => [c.url.pathname.split('/').pop(), c.url.searchParams.get('q'), c.url.searchParams.get('page')])).toEqual([
      ['search', 'booktok', '1'],
      ['search', 'books', '2'],
      ['trending', null, '1'],
    ])
  })

  it('sends her customer id with the call, and still works without one', async () => {
    const { calls, fetchImpl } = fake()
    await createKlipy({ key: KEY, fetchImpl, customerId: async () => 'opaque' }).gifs('x')
    expect(calls[0]!.url.searchParams.get('customer_id')).toBe('opaque')
    const without = fake()
    await createKlipy({ key: KEY, fetchImpl: without.fetchImpl, customerId: async () => { throw new Error('no crypto') } }).gifs('x')
    expect(without.calls[0]!.url.searchParams.has('customer_id')).toBe(false)
  })
  it('keeps each topic\'s first page for the client\'s life: switching back costs no call', async () => {
    const { calls, fetchImpl } = fake()
    const klipy = createKlipy({ key: KEY, fetchImpl })
    const booktok = await klipy.gifs('', 1, 'booktok')
    await klipy.gifs('', 1, 'lesen')
    await klipy.gifs('', 1, 'trending')
    const again = await klipy.gifs('', 1, 'booktok')
    expect(calls).toHaveLength(3)
    expect(again).toEqual(booktok)
    expect(again.data!.next).toBe(booktok.data!.next)
  })

  it('shares one call between two requests for the same topic in flight', async () => {
    const { calls, fetchImpl } = fake()
    const klipy = createKlipy({ key: KEY, fetchImpl })
    const [a, b] = await Promise.all([klipy.gifs('', 1, 'buecher'), klipy.gifs('', 1, 'buecher')])
    expect(calls).toHaveLength(1)
    expect(a).toEqual(b)
  })

  it('does not keep a failure, a search or a later page: each of those asks KLIPY again', async () => {
    let answer = new Response('{}', { status: 500 })
    const calls: string[] = []
    const flaky = (async (input: string | URL | Request) => {
      calls.push(String(input))
      return answer
    }) as typeof fetch
    const klipy = createKlipy({ key: KEY, fetchImpl: flaky })
    expect((await klipy.gifs('', 1, 'lesen')).error).not.toBeNull()
    answer = new Response(JSON.stringify(SEARCH), { status: 200, headers: { 'content-type': 'application/json' } })
    expect((await klipy.gifs('', 1, 'lesen')).error).toBeNull()
    expect((await klipy.gifs('', 1, 'lesen')).error).toBeNull()
    expect(calls).toHaveLength(2)
    await klipy.gifs('Freude', 1, 'lesen')
    await klipy.gifs('Freude', 1, 'lesen')
    expect(calls).toHaveLength(4)
    await klipy.gifs('', 2, 'lesen')
    await klipy.gifs('', 2, 'lesen')
    expect(calls).toHaveLength(6)
  })

  it('ends on the last tap: a stale answer that comes back late is dropped', async () => {
    const latest = latestRequest()
    const first = latest.start()
    const second = latest.start()
    expect(latest.isCurrent(first)).toBe(false)
    expect(latest.isCurrent(second)).toBe(true)
    const third = latest.start()
    expect(latest.isCurrent(second)).toBe(false)
    expect(latest.isCurrent(third)).toBe(true)
    latest.cancel()
    expect(latest.isCurrent(third)).toBe(false)
  })


  it('says it in German when KLIPY does not answer, or the phone has no connection', async () => {
    const down = createKlipy({ key: KEY, fetchImpl: fake({ error: 'nope' }, 500).fetchImpl })
    expect((await down.gifs('x')).error).toBe('KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.')
    const limited = createKlipy({ key: KEY, fetchImpl: fake({}, 429).fetchImpl })
    expect((await limited.gifs('x')).error).toBe('KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.')
    const nonsense = createKlipy({ key: KEY, fetchImpl: fake({ result: false }).fetchImpl })
    expect((await nonsense.gifs('x')).error).toBe('KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.')
    const offline = createKlipy({ key: KEY, fetchImpl: (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch })
    const result = await offline.gifs('x')
    expect(result.data).toBeNull()
    expect(result.error).not.toContain('KLIPY antwortet')
  })

  it('tells KLIPY which GIF she sent, with her words and her opaque id, and never fails her', async () => {
    const { calls, fetchImpl } = fake({ result: true })
    const klipy = createKlipy({ key: KEY, fetchImpl, customerId: async () => 'opaque' })
    const gif = toPage(SEARCH)!.items[0]!
    await klipy.share(gif, 'Freude')
    expect(calls[0]!.url.href).toBe(klipyShareUrl(KEY, gif.id))
    expect(calls[0]!.init?.method).toBe('POST')
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ customer_id: 'opaque', q: 'Freude' })
    await klipy.share(gif, '')
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({ customer_id: 'opaque' })
    const broken = createKlipy({ key: KEY, fetchImpl: (async () => { throw new Error('down') }) as typeof fetch })
    await expect(broken.share(gif, 'x')).resolves.toBeUndefined()
  })
})

describe('posting a GIF from KLIPY (the local stack)', () => {
  const url = toPage(SEARCH)!.items[0]!.url

  it('posts KLIPY\'s address; the other member gets it, the sender again on a retry', async () => {
    const [ida, berit] = await Promise.all([signUpMember('Ida Klipy'), signUpMember('Berit Klipy')])
    await Promise.all([completeMember(ida), completeMember(berit)])
    const conversation = await connectMembers(ida, berit)
    const clientId = crypto.randomUUID()
    const sent = await createChat(ida.client).sendMedia(conversation, { kind: 'gif', url, width: 498, height: 278 }, clientId)
    expect(sent.error).toBeNull()
    expect(sent.data!.media).toEqual({ kind: 'gif', path: null, url, width: 498, height: 278, durationMs: null, peaks: null })
    const again = await createChat(ida.client).sendMedia(conversation, { kind: 'gif', url, width: 498, height: 278 }, clientId)
    expect(again.data!.id).toBe(sent.data!.id)

    const page = await createChat(berit.client).messages(conversation)
    expect(page.data!.messages.find((m) => m.media?.url === url)?.senderId).toBe(ida.id)
    const [row] = await sql<{ media_path: string | null; media_url: string }>(
      `select media_path, media_url from public.messages where id = $1`,
      [sent.data!.id],
    )
    expect(row).toEqual({ media_path: null, media_url: url })
  })

  it('refuses an address that is not KLIPY\'s, in German', async () => {
    const [ida, berit] = await Promise.all([signUpMember('Ida Fremd'), signUpMember('Berit Fremd')])
    await Promise.all([completeMember(ida), completeMember(berit)])
    const conversation = await connectMembers(ida, berit)
    for (const bad of ['https://media.giphy.com/media/abc/200w.webp', 'https://evil.example/static.klipy.com/a.webp', 'http://static.klipy.com/a.webp']) {
      const result = await createChat(ida.client).sendMedia(conversation, { kind: 'gif', url: bad, width: 10, height: 10 }, crypto.randomUUID())
      expect(result.error).toBe('Das GIF konnte nicht gesendet werden. Bitte versuch es noch einmal.')
    }
  })
})
