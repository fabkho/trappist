import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import {
  createKlipy,
  GIF_ERROR_WORDS,
  GIF_FEEDS,
  KLIPY_MEDIA_HOST,
  klipySearch,
  latestRequest,
  LOCALE,
  MAX_QUERY,
  toGif,
  toPage,
  TOPIC_QUERIES,
  type GifInvoke,
} from '@/data/klipy'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember } from './support/member'
import { sql } from './support/stack'

/**
 * The chat's GIF picker and KLIPY (#68; server-side since the `klipy-gif` port). The picker's calls
 * go through the authenticated `klipy-gif` edge function, never with a browser key: the phone sends
 * the words, the page, the feed and its locale; the function holds `KLIPY_API_KEY` and answers a
 * page of normalised GIFs or a code the app words. Nothing here reaches KLIPY: the answers are
 * recorded ones (fixtures/klipy-*.json, a search for "booktok" and trending, as the API sent them
 * with `format_filter=webp`, the long `blur_preview` left out), and the function call is a fake
 * `invoke`. Posting a GIF (`send_gif`) runs against the local stack, as the other chat tests do.
 */

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const SEARCH = fixture('klipy-search.json')
const TRENDING = fixture('klipy-trending.json')
const SEARCH_PAGE = toPage(SEARCH)!
const TRENDING_PAGE = toPage(TRENDING)!

describe('what KLIPY answers', () => {
  it('reads a search page: the preview, the sent rendition, KLIPY\'s order, the next page', () => {
    expect(SEARCH_PAGE.items).toHaveLength(SEARCH.data.data.length)
    expect(SEARCH_PAGE.items.map((g) => g.id)).toEqual(SEARCH.data.data.map((g: { slug: string }) => g.slug))
    const first = SEARCH_PAGE.items[0]!
    const raw = SEARCH.data.data[0].file
    expect(first).toMatchObject({
      preview: raw.sm.webp.url,
      width: raw.sm.webp.width,
      height: raw.sm.webp.height,
      url: raw.md.webp.url,
      sentWidth: raw.md.webp.width,
      sentHeight: raw.md.webp.height,
    })
    expect(SEARCH_PAGE.next).toBe(2)
    expect(TRENDING_PAGE.items.length).toBeGreaterThan(0)
  })

  it('uses KLIPY\'s URLs as they are, and only from KLIPY\'s media hosts', () => {
    for (const gif of [...SEARCH_PAGE.items, ...TRENDING_PAGE.items]) {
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

  it('has the feeds the picker shows: three topics, each one search, and KLIPY\'s trending', () => {
    expect(GIF_FEEDS).toEqual(['booktok', 'lesen', 'buecher', 'trending'])
    expect(TOPIC_QUERIES).toEqual({ booktok: 'booktok', lesen: 'reading', buecher: 'books' })
  })
})

describe('the provider through the klipy-gif function', () => {
  function fake(answer: { data?: unknown; error?: unknown; status?: number } = {}) {
    const calls: Array<Parameters<GifInvoke>[0]> = []
    const invoke: GifInvoke = async (body) => {
      calls.push(body)
      return {
        data: answer.error ? null : ('data' in answer ? answer.data : { items: SEARCH_PAGE.items, next: SEARCH_PAGE.next }),
        error: answer.error ?? null,
        response: new Response(null, { status: answer.status ?? 200 }),
      }
    }
    return { calls, invoke }
  }

  it('sends the words, page, feed and locale; never a key, customer id or share ping', async () => {
    const { calls, invoke } = fake()
    const search = klipySearch(invoke, (code) => code, LOCALE)
    const result = await search('  Freude  ', 1.9, 'lesen')
    expect(result.error).toBeNull()
    expect(result.data!.items).toEqual(SEARCH_PAGE.items)
    expect(result.data!.next).toBe(SEARCH_PAGE.next)
    expect(calls[0]).toEqual({ q: 'Freude', page: 1, feed: 'lesen', locale: 'de' })
    expect(Object.keys(calls[0]!).sort()).toEqual(['feed', 'locale', 'page', 'q'])
    await search('x'.repeat(80), 0, 'booktok')
    expect(calls[1]!.q).toHaveLength(MAX_QUERY)
    expect(calls[1]!.page).toBe(1)
  })

  it('asks with the app locale: en becomes us, another valid code passes, absent leaves it to the function', async () => {
    const { calls, invoke } = fake()
    await klipySearch(invoke, (code) => code, 'en')('', 1, 'booktok')
    await klipySearch(invoke, (code) => code, 'fr')('', 1, 'trending')
    await klipySearch(invoke, (code) => code, undefined)('', 1, 'buecher')
    expect(calls.map((c) => c.locale)).toEqual(['us', 'fr', undefined])
    expect('locale' in calls[2]!).toBe(false)
  })

  it('normalises the function\'s page and refuses an answer that is not one', async () => {
    const ok = await createKlipy({ invoke: fake({ data: { items: TRENDING_PAGE.items, next: null } }).invoke }).gifs('', 1, 'trending')
    expect(ok.error).toBeNull()
    expect(ok.data).toEqual({ items: TRENDING_PAGE.items, next: null })
    for (const bad of [{ data: { items: [], next: 0 } }, { data: { items: 'nope', next: 1 } }, { data: null }, { data: {} }]) {
      const result = await createKlipy({ invoke: fake(bad).invoke }).gifs('x')
      expect(result.data).toBeNull()
      expect(result.error).toBe(GIF_ERROR_WORDS.unknown)
    }
  })

  it('words not_configured, gif_unavailable, rate limits, network and unknown failures, never throwing', async () => {
    expect(await createKlipy({ invoke: fake({ data: { error: 'not_configured' } }).invoke }).gifs('x')).toEqual({
      data: null,
      error: GIF_ERROR_WORDS.not_configured,
    })
    expect(await createKlipy({ invoke: fake({ data: { error: 'gif_unavailable' } }).invoke }).gifs('x')).toEqual({
      data: null,
      error: GIF_ERROR_WORDS.gif_unavailable,
    })
    expect(await createKlipy({ invoke: fake({ error: { message: 'boom' }, status: 429 }).invoke }).gifs('x')).toEqual({
      data: null,
      error: GIF_ERROR_WORDS.rate_limited,
    })
    expect(await createKlipy({ invoke: fake({ error: { message: 'boom' }, status: 500 }).invoke }).gifs('x')).toEqual({
      data: null,
      error: GIF_ERROR_WORDS.unknown,
    })
    const offline: GifInvoke = async () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await createKlipy({ invoke: offline }).gifs('x')).toEqual({ data: null, error: GIF_ERROR_WORDS.offline })
    for (const sentence of Object.values(GIF_ERROR_WORDS)) expect(sentence.length).toBeGreaterThan(0)
    expect(GIF_ERROR_WORDS.gif_unavailable).toBe('KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.')
  })

  it('ends on the last tap: a stale answer that comes back late is dropped', () => {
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
})

describe('posting a GIF from KLIPY (the local stack)', () => {
  const url = SEARCH_PAGE.items[0]!.url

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
