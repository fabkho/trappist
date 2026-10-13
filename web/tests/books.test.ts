import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bookQuery, createBookSearch, isAbort } from '@/data/bookSearch'
import { createMembers } from '@/data/members'
import { createProfile } from '@/data/profile'
import {
  appleArtwork,
  appleSearchUrl,
  authorLine,
  bookTitle,
  cleanQuery,
  coverHostAllowed,
  blurbText,
  fromApple,
  fromOpenLibrary,
  looksLikeImage,
  MATCH,
  matchQuality,
  MAX_HITS,
  mergeBooks,
  normalise,
  openLibraryQuery,
  pickIsbn,
  openLibrarySearchUrl,
  type AppleItem,
  type OpenLibraryDoc,
} from '../../supabase/functions/books/catalog'
import { completeMember, signUpMember, type Member } from './support/member'
import { serviceRoleKey, sql, stack } from './support/stack'

/**
 * The book search behind every book list of the profile: the Edge Function
 * `books` (supabase/functions/books) and the app's side of it
 * (app/data/bookSearch.ts). The pure parts run anywhere; the function itself
 * runs against an Apple/Open Library stub on this machine (the function reaches
 * it as host.docker.internal), served with the local secrets (README, "Book
 * search locally"):
 *   supabase functions serve --env-file /tmp/trappist-media-local-secrets
 * with BOOKS_APPLE_BASE, BOOKS_OPENLIBRARY_BASE and BOOKS_COVERS_BASE pointing at
 * the stub (its port is read from that file), and BOOKS_ANSWER_MS and
 * BOOKS_APPLE_REST_MS short (a few seconds), so a second run asks the stub
 * again. Without it, that part is skipped and says why. Live APIs are never
 * asked (as in Libellus).
 */

// ------------------------------------------------------------- answers

const STUB = 'http://host.docker.internal:54397'

function appleItem(trackName: string, artistName: string, releaseDate: string, id: number, rating = 0): AppleItem {
  return {
    kind: 'ebook',
    trackId: id,
    trackName,
    artistName,
    releaseDate,
    artworkUrl100: `${STUB}/apple/art/${id}.jpg/100x100bb.jpg`,
    userRatingCount: rating,
  }
}

const APPLE_LEGEND = {
  results: [
    appleItem('Ich bin Legende: Roman', 'Richard Matheson', '2014-03-10T07:00:00Z', 11, 40),
    appleItem('I Am Legend', 'Richard Matheson', '2011-07-01T07:00:00Z', 12, 900),
    appleItem('Summary of I Am Legend', 'Quick Reads', '2020-01-01T07:00:00Z', 13, 2),
    appleItem('I Am Legend &amp; Other Stories', 'Richard Matheson', '2010-01-01T07:00:00Z', 14),
    { kind: 'song', trackId: 15, trackName: 'I Am Legend (Theme)' },
  ],
}

const OL_LEGEND: { docs: OpenLibraryDoc[] } = {
  docs: [
    {
      key: '/works/OL1W',
      title: 'I Am Legend',
      author_name: ['Richard Matheson'],
      first_publish_year: 1954,
      cover_i: 101,
      readinglog_count: 5000,
      editions: { docs: [{ key: '/books/OL1M', title: 'Ich bin Legende', cover_i: 102, language: ['ger'] }] },
    },
    {
      key: '/works/OL2W',
      title: 'Legend of the Seeker',
      author_name: ['Someone Else'],
      first_publish_year: 2008,
    },
  ],
}

// ------------------------------------------------------------ pure parts

describe('what the function asks', () => {
  it('Apple: ebooks in the German storefront, the words only', () => {
    const url = new URL(appleSearchUrl('https://itunes.apple.com/', 'I am Leg'))
    expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      term: 'I am Leg',
      media: 'ebook',
      entity: 'ebook',
      country: 'de',
      limit: '15',
    })
  })

  it('Open Library: the reduced fields and the German hint', () => {
    const url = new URL(openLibrarySearchUrl('https://openlibrary.org', 'Ich bin'))
    expect(url.pathname).toBe('/search.json')
    expect(url.searchParams.get('q')).toBe('Ich bin*')
    expect(url.searchParams.get('lang')).toBe('de')
    expect(url.searchParams.get('limit')).toBe('10')
    expect(url.searchParams.get('fields')).toContain('editions.title')
    expect(url.searchParams.get('fields')).toContain('isbn')
  })

  it('Open Library: the last word as a prefix, no Solr syntax from her', () => {
    expect(openLibraryQuery('I am Leg')).toBe('I am Leg*')
    expect(openLibraryQuery('Die Mitternachtsbib')).toBe('Die Mitternachtsbib*')
    expect(openLibraryQuery('Kairos: Roman (2021)')).toBe('Kairos Roman 2021*')
    expect(openLibraryQuery('title:x author:"yz"')).toBe('title x author yz*')
    expect(openLibraryQuery('Faust I')).toBe('Faust I')
    expect(openLibraryQuery('***')).toBe('')
  })

  it('a query is two characters or more, folded, at most 120', () => {
    expect(cleanQuery('  I  ')).toBeNull()
    expect(cleanQuery(42)).toBeNull()
    expect(cleanQuery('  I   am\nLeg ')).toBe('I am Leg')
    expect(cleanQuery('x'.repeat(300))!.length).toBe(120)
    expect(bookQuery('a')).toBeNull()
    expect(bookQuery(' ab ')).toBe('ab')
  })
})

describe('what it makes of the answers (from Libellus)', () => {
  it('titles without a genre-only subtitle, entities decoded; a real subtitle stays', () => {
    expect(bookTitle('Ich bin Legende: Roman')).toBe('Ich bin Legende')
    expect(bookTitle('Der Schwarm – Thriller')).toBe('Der Schwarm')
    expect(bookTitle('Die Mittagsfrau (Roman)')).toBe('Die Mittagsfrau')
    expect(bookTitle('Kairos: Roman | Deutscher Buchpreis 2023')).toBe('Kairos')
    expect(bookTitle('Piranesi: Drawings')).toBe('Piranesi: Drawings')
    expect(bookTitle('Krimi')).toBe('Krimi')
    expect(bookTitle('Klara &amp; die Sonne.')).toBe('Klara & die Sonne')
    expect(bookTitle('Harry Potter und der Stein der Weisen (Enhanced Edition)')).toBe('Harry Potter und der Stein der Weisen')
    expect(bookTitle('Der Process (Ungekürzte Lesung)')).toBe('Der Process')
  })

  it('authors: two named, more abbreviated', () => {
    expect(authorLine(['Terry Pratchett', 'Neil Gaiman'])).toBe('Terry Pratchett und Neil Gaiman')
    expect(authorLine(['A', 'B', 'C'])).toBe('A u. a.')
    expect(authorLine([])).toBe('')
  })

  it('matches like Libellus: title first, then title and author', () => {
    expect(normalise('Klára & the Sun!')).toBe('klara and the sun')
    expect(matchQuality('I am Legend', { title: 'I Am Legend', authors: [] })).toBe(MATCH.title)
    expect(matchQuality('piranesi clarke', { title: 'Piranesi', authors: ['Susanna Clarke'] })).toBe(MATCH.titleAndAuthor)
    expect(matchQuality('I am Leg', { title: 'I Am Legend', authors: [] })).toBe(MATCH.titleWordStart)
  })

  it('reads Apple (ebooks only, artwork at list size) and Open Library (German edition title too)', () => {
    const apple = fromApple(APPLE_LEGEND)
    expect(apple).toHaveLength(4)
    // Apple's translator is not an author here.
    expect(fromApple({ results: [appleItem('Harry Potter', 'J.K. Rowling, Klaus Fritz', '2015', 1)] })[0]!.authors).toEqual(['J.K. Rowling'])
    expect(apple[0]).toMatchObject({ titles: ['Ich bin Legende'], authors: ['Richard Matheson'], year: 2014 })
    expect(apple[0]!.cover).toBe(`${STUB}/apple/art/11.jpg/120x180bb.jpg`)
    expect(apple[3]!.titles).toEqual(['I Am Legend & Other Stories'])
    const ol = fromOpenLibrary(OL_LEGEND, 'https://covers.openlibrary.org')
    expect(ol[0]).toMatchObject({ titles: ['Ich bin Legende', 'I Am Legend'], year: 1954, cover: 'https://covers.openlibrary.org/b/id/102-M.jpg' })
    expect(fromApple({ nonsense: true })).toEqual([])
    expect(fromOpenLibrary(null, 'x')).toEqual([])
    expect(appleArtwork('https://x.mzstatic.com/a/b.jpg/100x100bb.jpg')).toBe('https://x.mzstatic.com/a/b.jpg/120x180bb.jpg')
  })

  it('Klappentext and ISBN: Apple\'s description as plain text, Open Library\'s German ISBN-13; a book found by both has both', () => {
    expect(blurbText('Winner of the &quot;Prize&quot;<br/>\n<br/>\n______<br/>\nPiranesi lives &amp; waits.')).toBe(
      'Winner of the "Prize"\n\nPiranesi lives & waits.',
    )
    expect(blurbText(undefined)).toBeNull()
    expect(blurbText('<br/> ')).toBeNull()
    const long = blurbText(`${'wort '.repeat(600)}`)!
    expect(long.length).toBeLessThanOrEqual(2000)
    expect(long.endsWith('…')).toBe(true)
    expect(pickIsbn(['1635575648', '9781635575637', '9783453321984'])).toBe('9783453321984')
    expect(pickIsbn(['1635575648', '9781635575637'])).toBe('9781635575637')
    expect(pickIsbn(['163557564X'])).toBe('163557564X')
    expect(pickIsbn(['abc', 3, undefined])).toBeNull()
    expect(pickIsbn(undefined)).toBeNull()
    const apple = fromApple({ results: [{ ...appleItem('Piranesi', 'Susanna Clarke', '2020', 5), description: 'Ein Haus.<br/>Ein Mann.' }] })
    const ol = fromOpenLibrary({ docs: [{ key: '/works/OL1W', title: 'Piranesi', author_name: ['Susanna Clarke'], isbn: ['9781635575637'] }] }, 'https://covers.openlibrary.org')
    expect(mergeBooks('Piranesi', { apple, openlibrary: ol })[0]).toMatchObject({ isbn: '9781635575637', blurb: 'Ein Haus.\nEin Mann.' })
  })

  it('one row per book, the year the book first came out, summaries last, at most 8', () => {
    const apple = fromApple(APPLE_LEGEND)
    const ol = fromOpenLibrary(OL_LEGEND, 'https://covers.openlibrary.org')
    const hits = mergeBooks('I am Leg', { apple, openlibrary: ol })
    // Apple's "I Am Legend" and Open Library's work are one row: Apple's cover, Open Library's year.
    expect(hits[0]).toEqual({
      title: 'I Am Legend',
      author: 'Richard Matheson',
      year: 1954,
      cover: `${STUB}/apple/art/12.jpg/120x180bb.jpg`,
      isbn: null,
      blurb: null,
    })
    expect(hits.filter((hit) => hit.title === 'I Am Legend')).toHaveLength(1)
    expect(hits.at(-1)!.title).toBe('Summary of I Am Legend')
    // "Legend of the Seeker" shares one word of three: not offered.
    expect(hits.map((hit) => hit.title)).not.toContain('Legend of the Seeker')

    // In German, the German edition: Apple's "Ich bin Legende: Roman" and Open Library's German title are one row.
    const german = mergeBooks('Ich bin Leg', { apple, openlibrary: ol })
    expect(german[0]).toMatchObject({ title: 'Ich bin Legende', author: 'Richard Matheson', year: 1954 })
    expect(german.filter((hit) => hit.title === 'Ich bin Legende')).toHaveLength(1)

    // A calendar sold as a book sinks below the book.
    const noisy = mergeBooks('Ich bin Leg', {
      apple: fromApple({
        results: [
          appleItem('Ich Bin Keine Legende Ich Bin Dreher', 'Dreher Kalender 2020', '2019', 50, 9999),
          appleItem('Ich bin Legende', 'Richard Matheson', '2014', 51),
        ],
      }),
    })
    expect(noisy.map((hit) => hit.title)).toEqual(['Ich bin Legende', 'Ich Bin Keine Legende Ich Bin Dreher'])

    const many = Array.from({ length: 20 }, (_, i) => appleItem(`Legende ${i}`, 'X', '2000-01-01', 100 + i))
    expect(mergeBooks('Legende', { apple: fromApple({ results: many }) })).toHaveLength(MAX_HITS)
  })

  it('a failed source is left out; none at all is an empty list', () => {
    const hits = mergeBooks('I am Leg', { openlibrary: fromOpenLibrary(OL_LEGEND, 'https://covers.openlibrary.org') })
    expect(hits[0]).toMatchObject({ title: 'I Am Legend', year: 1954, cover: 'https://covers.openlibrary.org/b/id/102-M.jpg' })
    expect(mergeBooks('I am Leg', {})).toEqual([])
  })

  it('fetches covers only from the cover hosts', () => {
    expect(coverHostAllowed('https://is3-ssl.mzstatic.com/image/thumb/x/120x180bb.jpg')).toBe(true)
    expect(coverHostAllowed('https://covers.openlibrary.org/b/id/1-M.jpg')).toBe(true)
    expect(coverHostAllowed('https://ia800100.us.archive.org/view_archive.php?x=1')).toBe(true)
    expect(coverHostAllowed('http://covers.openlibrary.org/b/id/1-M.jpg')).toBe(false)
    expect(coverHostAllowed('https://example.com/cover.jpg')).toBe(false)
    expect(coverHostAllowed('https://mzstatic.com.evil.test/x.jpg')).toBe(false)
    expect(coverHostAllowed('http://host.docker.internal:1/x', ['host.docker.internal'])).toBe(true)
    expect(coverHostAllowed('file:///etc/passwd', ['host.docker.internal'])).toBe(false)
    expect(looksLikeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true)
    expect(looksLikeImage(new TextEncoder().encode('<html>nope</html>'))).toBe(false)
  })
})

// --------------------------------------------------------- the data layer

/** A client whose function answers as told; what was invoked is kept. */
function fakeClient(answer: (name: string, options: { body?: unknown; signal?: AbortSignal }) => Promise<{ data: unknown; error: unknown }>) {
  const calls: Array<{ name: string; body?: unknown }> = []
  const client = {
    functions: {
      invoke: (name: string, options: { body?: unknown; signal?: AbortSignal } = {}) => {
        calls.push({ name, body: options.body })
        return answer(name, options)
      },
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

describe('the app side (data/bookSearch.ts)', () => {
  const legend = { title: 'I Am Legend', author: 'Richard Matheson', year: 1954, cover: 'https://x.mzstatic.com/a.jpg', isbn: null, blurb: null }

  it('asks the function with the folded words; remembers a found answer for the session', async () => {
    const { client, calls } = fakeClient(async () => ({ data: { items: [legend] }, error: null }))
    const search = createBookSearch(client)
    expect(await search.search(' I  am Leg ')).toEqual([legend])
    expect(await search.search('i am leg')).toEqual([legend])
    expect(calls).toEqual([{ name: 'books', body: { q: 'I am Leg', stream: true } }])
  })

  it('too short asks nothing', async () => {
    const { client, calls } = fakeClient(async () => ({ data: { items: [legend] }, error: null }))
    expect(await createBookSearch(client).search('I')).toEqual([])
    expect(calls).toEqual([])
  })

  it('any failure is an empty list (and is asked again next time)', async () => {
    let fail = true
    const { client, calls } = fakeClient(async () =>
      fail ? { data: null, error: new Error('FunctionsFetchError') } : { data: { items: [legend] }, error: null },
    )
    const search = createBookSearch(client)
    expect(await search.search('I am Leg')).toEqual([])
    fail = false
    expect(await search.search('I am Leg')).toEqual([legend])
    expect(calls).toHaveLength(2)
  })

  it('drops what is not a suggestion and never shows more than eight', async () => {
    const items = [
      { title: '  ', author: 'x' },
      { title: 'Emma', author: 42, year: '1815', cover: '' },
      ...Array.from({ length: 12 }, (_, i) => ({ ...legend, title: `Band ${i}` })),
    ]
    const { client } = fakeClient(async () => ({ data: { items }, error: null }))
    const found = await createBookSearch(client).search('Emma')
    expect(found[0]).toEqual({ title: 'Emma', author: '', year: null, cover: null, isbn: null, blurb: null })
    expect(found).toHaveLength(8)
  })

  it('a newer query aborts the one under way', async () => {
    const { client } = fakeClient(
      (_name, { signal }) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () => resolve({ data: null, error: new Error('aborted') }))
        }),
    )
    const controller = new AbortController()
    const pending = createBookSearch(client).search('I am Leg', controller.signal)
    controller.abort()
    await expect(pending).rejects.toSatisfy(isAbort)
  })
})

// ---------------------------------------------------------- served

const SECRETS_FILE = process.env.FUNCTIONS_LOCAL_SECRETS || '/tmp/trappist-media-local-secrets'
const secrets: Record<string, string> = existsSync(SECRETS_FILE)
  ? Object.fromEntries(
      readFileSync(SECRETS_FILE, 'utf8')
        .split('\n')
        .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => m !== null)
        .map((m) => [m[1]!, m[2]!]),
    )
  : {}
const STUB_PORT = Number(new URL(secrets.BOOKS_APPLE_BASE || 'http://x:0').port || 0)

const served = await fetch(`${stack.url}/functions/v1/books`, { method: 'OPTIONS' })
  .then((r) => r.status === 204 || r.status === 401)
  .catch(() => false)
const ready = served && STUB_PORT > 0
if (!ready) {
  console.warn(
    `books: the function part is skipped (served: ${served}, stub bases in ${SECRETS_FILE}: ${STUB_PORT > 0}). ` +
      'Run `supabase functions serve --env-file /tmp/trappist-media-local-secrets` (README, "Book search locally").',
  )
}

describe.skipIf(!ready)('the function, against an Apple/Open Library stub', () => {
  const asked: Array<{ path: string; query: Record<string, string>; headers: IncomingMessage['headers'] }> = []
  /** Queries the stub's Apple refuses (to see the function carry on without it). */
  const appleDown = new Set<string>()
  /** How long the stub's Open Library keeps an answer back. */
  let openLibraryDelayMs = 0
  let stub: Server
  let wanda: Member
  const COVER = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')

  beforeAll(async () => {
    stub = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://stub')
      asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers })
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (
        url.pathname.startsWith('/apple/art/') ||
        url.pathname.startsWith('/covers/b/id/') ||
        url.pathname.startsWith('/wiki/img/')
      ) {
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': COVER.length })
        res.end(COVER)
        return
      }
      if (url.pathname === '/covers/html') {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end('<html>not a cover</html>')
        return
      }
      const q = url.searchParams.get('term') ?? url.searchParams.get('q') ?? ''
      if (url.pathname === '/apple/search' && url.searchParams.get('media') === 'tvShow') {
        // Apple TV: a season of any series whose title starts with "Serie A", none for the rest.
        return send(200, q.startsWith('Serie A')
          ? { results: [{ collectionName: `${q}, Staffel 1`, artworkUrl100: `${STUB}/apple/art/tv-${encodeURIComponent(q)}.jpg/100x100bb.jpg` }] }
          : { results: [] })
      }
      if (url.pathname.startsWith('/wiki/') && url.pathname.endsWith('/w/api.php')) {
        // Wikipedia: the German article of "Film B (2005)" has a lead image; "Serie C" has none but links to an
        // English article that does.
        const lang = url.pathname.split('/')[2]
        const search = url.searchParams.get('gsrsearch') ?? ''
        const titles = url.searchParams.get('titles') ?? ''
        const pages: Record<string, unknown> = {}
        if (lang === 'de' && search.startsWith('Film B')) {
          pages['1'] = { title: search, thumbnail: { source: `${STUB}/wiki/img/film-b.jpg` } }
        } else if (lang === 'de' && search.startsWith('Serie C')) {
          pages['2'] = { title: search, langlinks: [{ lang: 'en', '*': `${search} (TV series)` }] }
        } else if (lang === 'en' && titles.startsWith('Serie C')) {
          pages['3'] = { title: titles, thumbnail: { source: `${STUB}/wiki/img/serie-c.jpg` } }
        }
        return send(200, { query: { pages } })
      }
      if (url.pathname === '/apple/search' && q.startsWith('0 Rückfüllung')) {
        return send(200, { results: [appleItem(q.replace(' Richard Matheson', ''), 'Richard Matheson', '1954-08-01T00:00:00Z', 77)] })
      }
      if (url.pathname === '/apple/search') {
        if (appleDown.has(q)) return send(q.includes('429') ? 429 : 503, {})
        return send(200, /leg/i.test(q) ? APPLE_LEGEND : { results: [] })
      }
      if (url.pathname === '/openlibrary/search.json') {
        if (q.includes('ganz kaputt')) return send(500, {})
        // Open Library, the slower source, when a test says so: Apple's answer is the app's first list.
        if (openLibraryDelayMs > 0) return void setTimeout(() => send(200, /leg/i.test(q) ? OL_LEGEND : { docs: [] }), openLibraryDelayMs)
        return send(200, /leg/i.test(q) ? OL_LEGEND : { docs: [] })
      }
      send(404, {})
    })
    await new Promise<void>((resolve) => stub.listen(STUB_PORT, '0.0.0.0', resolve))
    // In the wizard: signed up, the profile not complete yet.
    wanda = await signUpMember('Wanda Wizard')
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => stub?.close(() => resolve()))
  })

  const tokenOf = async (member: Member) => (await member.client.auth.getSession()).data.session!.access_token
  const post = async (member: Member | null, body: unknown) =>
    fetch(`${stack.url}/functions/v1/books`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: stack.anonKey,
        ...(member ? { Authorization: `Bearer ${await tokenOf(member)}` } : {}),
      },
      body: JSON.stringify(body),
    })

  it('answers nobody who is not signed in', async () => {
    const res = await post(null, { q: 'I am Leg' })
    expect([401, 403]).toContain(res.status)
  })

  it('suggests, through the data layer, while her profile is not complete yet', async () => {
    asked.length = 0
    const found = await createBookSearch(wanda.client).search('I am Leg')
    expect(found[0]).toEqual({
      title: 'I Am Legend',
      author: 'Richard Matheson',
      year: 1954,
      cover: `${STUB}/apple/art/12.jpg/120x180bb.jpg`,
    })
    expect(found.length).toBeLessThanOrEqual(8)
    const apple = asked.find((a) => a.path === '/apple/search')!
    expect(apple.query).toMatchObject({ term: 'I am Leg', country: 'de', media: 'ebook' })
    const ol = asked.find((a) => a.path === '/openlibrary/search.json')!
    expect(ol.query).toMatchObject({ q: 'I am Leg*', lang: 'de', limit: '10' })
    expect(ol.headers['user-agent']).toContain('book search')
    // Nothing of the member reaches Apple or Open Library.
    for (const call of [apple, ol]) {
      expect(JSON.stringify(call.headers)).not.toContain(wanda.id)
      expect(call.headers.authorization).toBeUndefined()
      expect(call.headers['x-forwarded-for']).toBeUndefined()
    }
  })

  it('remembers an answer: the same words again ask nobody', async () => {
    await post(wanda, { q: 'Ich bin Leg' })
    asked.length = 0
    const res = await post(wanda, { q: 'ich  bin leg' })
    expect((await res.json()).items[0]).toMatchObject({ title: 'Ich bin Legende' })
    expect(asked).toEqual([])
  })

  it('a failing source is left out, both failing is an empty list, never an error', async () => {
    appleDown.add('I am Legen')
    const without = await (await post(wanda, { q: 'I am Legen' })).json()
    expect(without.items[0]).toMatchObject({ title: 'I Am Legend', cover: `${STUB}/covers/b/id/102-M.jpg` })
    appleDown.add('ganz kaputt')
    const res = await post(wanda, { q: 'ganz kaputt' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ items: [] })
    expect(await (await post(wanda, { q: 'x' })).json()).toEqual({ items: [] })
  })

  /** The `data:` events of a streamed answer, in order. */
  const events = async (res: Response) =>
    (await res.text())
      .split('\n\n')
      .filter((e) => e.startsWith('data: '))
      .map((e) => JSON.parse(e.slice(6)) as { items: Array<{ title: string; cover: string | null }>; partial?: true })

  it('streams: Apple’s list as soon as it has answered, the merged one when Open Library has', async () => {
    openLibraryDelayMs = 600
    const res = await post(wanda, { q: 'I am Legend', stream: true })
    // The headers are there at once; the stub's Open Library is asked while the body is read.
    const all = await events(res).finally(() => (openLibraryDelayMs = 0))
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    expect(all.map((e) => e.partial ?? false)).toEqual([true, false])
    const [first, full] = all as [(typeof all)[number], (typeof all)[number]]
    // First: Apple's rows with Apple's covers. Then: the same book merged with Open Library's (more rows, nothing lost).
    expect(first.items[0]).toMatchObject({ title: 'I Am Legend', cover: `${STUB}/apple/art/12.jpg/120x180bb.jpg` })
    expect(first.items.every((i) => i.cover?.includes('/apple/art/') ?? true)).toBe(true)
    expect(full.items.length).toBeGreaterThanOrEqual(first.items.length)
    expect(full.items.map((i) => i.title)).toEqual(expect.arrayContaining(first.items.map((i) => i.title)))
  })

  it('streams one event when there is nothing to show early: cached, Apple failing, both failing', async () => {
    // The answer of the test before is remembered: one event, the full list.
    const cached = await events(await post(wanda, { q: 'i am  legend', stream: true }))
    expect(cached).toHaveLength(1)
    expect(cached[0]).not.toHaveProperty('partial')
    expect(cached[0]!.items.length).toBeGreaterThan(0)
    appleDown.add('I am Legende')
    const noApple = await events(await post(wanda, { q: 'I am Legende', stream: true }))
    expect(noApple).toHaveLength(1)
    expect(noApple[0]!.items.length).toBeGreaterThan(0)
    expect(await events(await post(wanda, { q: 'ganz kaputt stream', stream: true }))).toEqual([{ items: [] }])
  })

  it('streams a cover through itself, from the cover hosts only', async () => {
    const search = createBookSearch(wanda.client)
    const url = await search.cover(`${STUB}/apple/art/12.jpg/120x180bb.jpg`)
    expect(url).toMatch(/^blob:/)
    const token = await tokenOf(wanda)
    const bytes = (path: string) =>
      fetch(`${stack.url}/functions/v1/books?cover=${encodeURIComponent(path)}`, {
        headers: { apikey: stack.anonKey, Authorization: `Bearer ${token}` },
      })
    const ok = await bytes(`${STUB}/covers/b/id/102-M.jpg`)
    expect(ok.status).toBe(200)
    expect(Buffer.from(await ok.arrayBuffer())).toEqual(COVER)
    expect((await bytes('https://example.com/cover.jpg')).status).toBe(400)
    expect((await bytes(`${STUB}/covers/html`)).status).toBe(404)
    expect(await search.cover('https://example.com/cover.jpg')).toBeNull()
  })

  it('answers no banned member', async () => {
    const banned = await signUpMember('Berta Gesperrt')
    await sql('update public.accounts set banned_at = now() where id = $1', [banned.id])
    expect((await post(banned, { q: 'I am Leg' })).status).toBe(403)
  })

  // ------------------------------------------------ covers stored with the book

  const COVER_PATH = /^books\/[0-9a-f]{32}\.jpg$/
  const run = Math.random().toString(36).slice(2, 8)
  const publicObject = (path: string) => fetch(`${stack.url}/storage/v1/object/public/covers/${path}`)

  it('keeps the picked suggestion\'s cover in our bucket, at the size the shelves need, once', async () => {
    asked.length = 0
    const source = `${STUB}/apple/art/12.jpg/120x180bb.jpg`
    const kept = await (await post(wanda, { store: source })).json()
    expect(kept.cover).toMatch(COVER_PATH)
    // Apple's artwork URL names its size: the copy is the larger one, fetched by our server alone.
    const fetched = asked.filter((a) => a.path.startsWith('/apple/art/'))
    expect(fetched.map((a) => a.path)).toEqual(['/apple/art/12.jpg/400x600bb.jpg'])
    expect(JSON.stringify(fetched[0]!.headers)).not.toContain(wanda.id)
    const object = await publicObject(kept.cover)
    expect(object.status).toBe(200)
    expect(object.headers.get('content-type')).toBe('image/jpeg')
    expect(Buffer.from(await object.arrayBuffer())).toEqual(COVER)
    // The same picture is the same file, however many members pick it.
    expect((await (await post(wanda, { store: source })).json()).cover).toBe(kept.cover)
  })

  it('keeps nothing from anywhere else, nothing that is no picture, nothing for a stranger', async () => {
    expect(await (await post(wanda, { store: 'https://example.com/cover.jpg' })).json()).toEqual({ cover: null })
    expect(await (await post(wanda, { store: `${STUB}/covers/html` })).json()).toEqual({ cover: null })
    expect(await (await post(wanda, { store: `${STUB}/covers/missing.jpg` })).json()).toEqual({ cover: null })
    expect([401, 403]).toContain((await post(null, { store: `${STUB}/covers/b/id/102-M.jpg` })).status)
    const banned = await signUpMember('Berta Gesperrt Zwei')
    await sql('update public.accounts set banned_at = now() where id = $1', [banned.id])
    expect((await post(banned, { store: `${STUB}/covers/b/id/102-M.jpg` })).status).toBe(403)
  })

  it('saves a picked book with our copy, keeps it when the list is saved again, and shows it to others', async () => {
    const cora = await signUpMember('Cora Cover')
    await completeMember(cora)
    const viewer = await signUpMember('Vera Viewer')
    await completeMember(viewer)
    const profile = createProfile(cora.client)
    const coverSource = `${STUB}/covers/b/id/102-M.jpg`

    const saved = await profile.setBooks('top', [
      { title: 'I Am Legend', author: 'Richard Matheson', coverSource },
      { title: 'Middlemarch', author: 'George Eliot' },
    ])
    expect(saved.error).toBeNull()
    const own = (await profile.getOwnProfile()).data!
    const stored = own.topBooks[0]!.cover!
    // The save answers with the kept cover, so the profile shows it without loading again.
    expect(saved.books).toEqual(own.topBooks)
    expect(stored).toMatch(/\/storage\/v1\/object\/public\/covers\/books\/[0-9a-f]{32}\.jpg$/)
    expect(own.topBooks[1]!.cover).toBeNull()
    expect(Buffer.from(await (await fetch(stored)).arrayBuffer())).toEqual(COVER)
    // No remote URL ever reaches the row.
    const [{ cover }] = await sql<{ cover: string }>('select cover from public.books where profile_id = $1 and position = 1 and kind = $2', [cora.id, 'top'])
    expect(cover).toMatch(COVER_PATH)

    // The list saved again as the form would send it (no cover source): the cover stays, reordered or not.
    await profile.setBooks('top', [{ title: 'Middlemarch', author: 'George Eliot' }, { title: 'I Am Legend', author: 'Richard Matheson' }])
    expect((await profile.getOwnProfile()).data!.topBooks.map((b) => b.cover)).toEqual([null, stored])

    // A source that cannot be kept never blocks the save: the book is saved without a cover.
    expect(await profile.setBooks('hate', [{ title: 'Ulysses', coverSource: 'https://example.com/x.jpg' }])).toEqual({
      error: null,
      field: null,
      books: [{ title: 'Ulysses', author: null, cover: null }],
    })
    expect((await profile.getOwnProfile()).data!.hateBooks).toEqual([{ title: 'Ulysses', author: null, cover: null }])

    // And another member's sheet carries it.
    const sheet = (await createMembers(viewer.client).getMemberProfile(cora.id)).data!
    expect(sheet.topBooks[1]!.cover).toBe(stored)
    expect(sheet.topBooks[0]!.cover).toBeNull()
  })

  // The `screens` mode of this function is the app cached from before TMDB (supabase/functions/screens): it looks
  // a typed title up on Apple TV and Wikipedia and remembers the poster by title in `screen_posters`; the follow-up
  // migration removes it together with the table.
  it('looks up the poster of a typed title for the app cached from before, once, and keeps our copy', async () => {
    const dora = await signUpMember('Dora Poster')
    await completeMember(dora)
    const series = `Serie A ${run}`
    const film = `Film B ${run} (2005)`
    const english = `Serie C ${run}`
    const unknown = `Nirgends ${run}`
    const posterOf = async (title: string) =>
      (await sql<{ cover: string | null }>('select cover from public.screen_posters where title_key = $1', [title.toLowerCase()]))[0]?.cover

    asked.length = 0
    expect(await (await post(dora, { screens: [series, film, english] })).json()).toEqual({ stored: 3 })
    for (const title of [series, film, english]) {
      expect(await posterOf(title)).toMatch(/^screens\/[0-9a-f]{32}\.jpg$/)
      expect((await publicObject((await posterOf(title))!)).status).toBe(200)
    }
    // A series asks Apple TV first; a film marked with its year, Wikipedia first; without a German image
    // Wikipedia's English article is followed.
    const tv = asked.filter((a) => a.path === '/apple/search' && a.query.media === 'tvShow')
    expect(tv.map((a) => a.query.term)).toContain(series)
    expect(tv.map((a) => a.query.term)).not.toContain(`Film B ${run}`) // found on Wikipedia, Apple is not asked
    expect(asked.some((a) => a.path === '/wiki/de/w/api.php' && a.query.gsrsearch === film)).toBe(true)
    expect(asked.some((a) => a.path === '/wiki/en/w/api.php' && a.query.titles === `${english} (TV series)`)).toBe(true)
    for (const call of asked) {
      expect(JSON.stringify(call.headers)).not.toContain(dora.id)
      expect(call.headers.authorization).toBeUndefined()
    }

    // Saved again: nobody is asked for what is known.
    asked.length = 0
    await post(dora, { screens: [film, series] })
    expect(asked).toEqual([])

    // A title without a poster is remembered as such for a week, not asked for on every save.
    await post(dora, { screens: [unknown] })
    expect(await posterOf(unknown)).toBeNull()
    asked.length = 0
    await post(dora, { screens: [unknown, series] })
    expect(asked).toEqual([])
  })

  it('does the backfill for the operator only: the best hit\'s cover for each book without one', async () => {
    // Books that sort before every other one (digits), so a round of two is these two and nobody else's.
    const found = `0 Rückfüllung ${run}`
    const unknown = `0 Stumm ${run}`
    const bea = await signUpMember('Bea Backfill')
    await completeMember(bea)
    for (const [position, title] of [found, unknown].entries()) {
      await sql(
        "insert into public.books (profile_id, kind, position, title, author) values ($1, 'sub', $2, $3, 'Richard Matheson')",
        [bea.id, position + 1, title],
      )
    }
    const ask = (token: string, body: unknown) =>
      fetch(`${stack.url}/functions/v1/books`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: stack.anonKey, Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
    const coverOf = async (title: string) =>
      (await sql<{ cover: string | null }>('select cover from public.books where title = $1', [title]))[0]!.cover

    // A member's token is no key to it, nor is the anon key.
    expect((await ask(await tokenOf(bea), { backfill: { limit: 2, only: 'books' } })).status).toBe(403)
    expect((await ask(stack.anonKey, { backfill: { limit: 2, only: 'books' } })).status).toBe(403)
    expect(await coverOf(found)).toBeNull()

    const round = await (await ask(serviceRoleKey(), { backfill: { limit: 2, only: 'books' } })).json()
    // One is a book the catalogue knows, the other one it does not: that one is left for the caller to skip.
    expect(round.books).toMatchObject({ stored: 1, missing: 1, deferred: 0, next_offset: 1 })
    expect(await coverOf(found)).toMatch(COVER_PATH)
    expect(await coverOf(unknown)).toBeNull()
    expect((await publicObject((await coverOf(found))!)).status).toBe(200)
    expect(round.screens).toMatchObject({ stored: 0, none: 0 })
  })

  // Last: Apple stays resting for BOOKS_APPLE_REST_MS (the local secrets shorten the minute).
  it('leaves Apple alone for a while after it says "too many"', async () => {
    appleDown.add('Ich bin Lege 429')
    await post(wanda, { q: 'Ich bin Lege 429' })
    asked.length = 0
    const next = await (await post(wanda, { q: 'Ich bin Legen' })).json()
    expect(next.items.length).toBeGreaterThan(0)
    expect(asked.some((a) => a.path === '/apple/search')).toBe(false)
  })
})
