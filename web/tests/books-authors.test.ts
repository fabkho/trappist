import { spawn, type ChildProcess } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  authorNameKey,
  fromOpenLibraryAuthors,
  mergeAuthors,
  openLibraryAuthorsUrl,
  type OpenLibraryAuthorDoc,
} from '../../supabase/functions/books/catalog'
import { signUpMember, type Member } from './support/member'
import { sql, stack } from './support/stack'

/**
 * The author search of the Edge Function `books` (supabase/functions/books): the names behind the profile
 * field "Auto-Buy-Autor:innen". The pure parts (what Open Library is asked, how its noisy answer is cleaned
 * and ranked) run anywhere. The function itself runs here too: the test starts it with Deno on a private
 * port, pointed at a stub of Open Library on this machine and at the local stack for the gate
 * (books_allowed), so it needs neither `supabase functions serve` nor its secrets file. Without Deno that
 * part is skipped and says so. Live APIs are never asked.
 */

// ------------------------------------------------------------- answers

/** Recorded-style: what Open Library's `search/authors.json` gave for "colleen hoover" (duplicates, inverted names, strings, strangers). */
const OL_COLLEEN: { docs: OpenLibraryAuthorDoc[] } = {
  docs: [
    { key: 'OL7315784A', name: 'Colleen Hoover', top_work: 'It Ends with Us', work_count: 142, readinglog_count: 61000 },
    { key: 'OL9999999A', name: 'Colleen Hoover', work_count: 0 },
    { key: 'OL8000001A', name: 'Hoover, Colleen', top_work: 'Verity', work_count: 12, readinglog_count: 300 },
    { key: 'OL8000002A', name: 'Pauline Vidal (Traduction) Colleen Hoover', top_work: 'Maybe Someday', work_count: 3, readinglog_count: 4 },
    { key: 'OL8000003A', name: 'Hoover Colleen,Tarryn Fisher', top_work: 'Never Never', work_count: 5, readinglog_count: 90 },
    { key: 'OL8000004A', name: 'Colleen McCullough', top_work: 'The Thorn Birds', work_count: 31, readinglog_count: 9000 },
    { name: 'No Key At All', work_count: 40, readinglog_count: 100 },
    { key: '/authors/OL1A', name: 'Slash Key', work_count: 40 },
    { key: 'OL8000005A', work_count: 40 },
    { key: 'OL8000006A', name: 'Only One Work', work_count: 1, readinglog_count: 5000 },
  ],
}

/** "sarah j*": a prefix ranks by what Open Library happens to find; the readers decide here. */
const OL_SARAH: { docs: OpenLibraryAuthorDoc[] } = {
  docs: [
    { key: 'OL1000001A', name: 'Sarah J. Mason', top_work: 'Mason Jar', work_count: 4, readinglog_count: 35 },
    { key: 'OL1000002A', name: 'Sarah J. Maas', top_work: 'A Court of Thorns and Roses', work_count: 62, readinglog_count: 24880 },
    { key: 'OL1000003A', name: 'Sarah Jio', top_work: '  The Violets of March ', work_count: 18, readinglog_count: 2100 },
    { key: 'OL1000004A', name: 'Sarah Jane Smith', top_work: '', work_count: 3 },
    { key: 'OL1000005A', name: 'Sarah J Nobody', work_count: 1, readinglog_count: 99999 },
  ],
}

// ------------------------------------------------------------ pure parts

describe('what the author search asks of Open Library', () => {
  it('the exact words, the reduced fields, no Solr syntax from her', () => {
    const url = new URL(openLibraryAuthorsUrl('https://openlibrary.org/', 'colleen hoover')!)
    expect(url.origin + url.pathname).toBe('https://openlibrary.org/search/authors.json')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'colleen hoover',
      limit: '20',
      fields: 'key,name,top_work,work_count,readinglog_count',
    })
    expect(new URL(openLibraryAuthorsUrl('https://openlibrary.org', 'author:"x y" -z')!).searchParams.get('q')).toBe('author x y z')
  })

  it('the prefix variant: the last word and a star', () => {
    expect(new URL(openLibraryAuthorsUrl('https://openlibrary.org', 'colleen hoo', { prefix: true })!).searchParams.get('q')).toBe('colleen hoo*')
    expect(new URL(openLibraryAuthorsUrl('https://openlibrary.org', 'sarah j', { prefix: true })!).searchParams.get('q')).toBe('sarah j*')
    expect(new URL(openLibraryAuthorsUrl('https://openlibrary.org', 'Sebastian Fitz*', { prefix: true })!).searchParams.get('q')).toBe('Sebastian Fitz*')
  })

  it('nothing to ask when only syntax is left', () => {
    expect(openLibraryAuthorsUrl('https://openlibrary.org', '***')).toBeNull()
    expect(openLibraryAuthorsUrl('https://openlibrary.org', '+ - "', { prefix: true })).toBeNull()
  })
})

describe('a name as a key', () => {
  it('case, accents, ß, punctuation and the order of the words do not matter', () => {
    expect(authorNameKey('Hoover, Colleen')).toBe(authorNameKey('Colleen Hoover'))
    expect(authorNameKey('COLLEEN  HOOVER.')).toBe('colleen hoover')
    expect(authorNameKey('Gabriel García Márquez')).toBe(authorNameKey('Marquez, Gabriel Garcia'))
    expect(authorNameKey('Heinz Strauß')).toBe(authorNameKey('strauss heinz'))
    expect(authorNameKey('J. K. Rowling')).toBe('j k rowling')
    expect(authorNameKey('Colleen Hoover')).not.toBe(authorNameKey('Colleen McCullough'))
    expect(authorNameKey('!!!')).toBe('')
  })
})

describe('what it makes of Open Library’s answer', () => {
  it('drops what has no key of the form OL…A, no name, or fewer than two works (a missing count is none)', () => {
    const names = fromOpenLibraryAuthors(OL_COLLEEN).map((a) => a.name)
    expect(names).toEqual([
      'Colleen Hoover',
      'Hoover, Colleen',
      'Pauline Vidal (Traduction) Colleen Hoover',
      'Hoover Colleen,Tarryn Fisher',
      'Colleen McCullough',
    ])
    expect(fromOpenLibraryAuthors({ docs: [{ key: 'OL1A', name: 'Two Works', work_count: 2 }] })).toHaveLength(1)
    expect(fromOpenLibraryAuthors({ docs: [{ key: `OL${'1'.repeat(13)}A`, name: 'Too Long A Key', work_count: 9 }] })).toEqual([])
  })

  it('reads the fields: works, readers (0 when missing), the top work trimmed or null', () => {
    const [jio, jane] = fromOpenLibraryAuthors(OL_SARAH).filter((a) => ['Sarah Jio', 'Sarah Jane Smith'].includes(a.name))
    expect(jio).toEqual({ key: 'OL1000003A', name: 'Sarah Jio', topWork: 'The Violets of March', works: 18, reads: 2100 })
    expect(jane).toEqual({ key: 'OL1000004A', name: 'Sarah Jane Smith', topWork: null, works: 3, reads: 0 })
  })

  it('"colleen hoover": one Colleen Hoover, the most-read first, shown by the clean spelling', () => {
    const hits = mergeAuthors([fromOpenLibraryAuthors(OL_COLLEEN)])
    expect(hits[0]).toEqual({ key: 'OL7315784A', name: 'Colleen Hoover', top_work: 'It Ends with Us', works: 142 })
    expect(hits.map((h) => h.name).filter((n) => /^Colleen Hoover$|Hoover, Colleen/.test(n))).toEqual(['Colleen Hoover'])
    // The strings with a translator and a co-author are other keys: kept, but below.
    expect(hits.map((h) => h.key)).toEqual(['OL7315784A', 'OL8000004A', 'OL8000003A', 'OL8000002A'])
    expect(hits.every((h) => Number.isInteger(h.works) && h.works >= 2)).toBe(true)
  })

  it('"sarah j*": by readers, not by the order Open Library gave', () => {
    const hits = mergeAuthors([fromOpenLibraryAuthors(OL_SARAH)])
    expect(hits.map((h) => h.name)).toEqual(['Sarah J. Maas', 'Sarah Jio', 'Sarah J. Mason', 'Sarah Jane Smith'])
    expect(hits[0]).toEqual({ key: 'OL1000002A', name: 'Sarah J. Maas', top_work: 'A Court of Thorns and Roses', works: 62 })
    expect(hits[1]!.top_work).toBe('The Violets of March')
    expect(hits[3]!.top_work).toBeNull()
  })

  it('the prefix fallback: the lists merge, the same author is one row', () => {
    const exact = fromOpenLibraryAuthors({ docs: [{ key: 'OL5A', name: 'Rebecca Yarrow', top_work: 'Tides', work_count: 3, readinglog_count: 12 }] })
    const prefix = fromOpenLibraryAuthors({
      docs: [
        { key: 'OL5A', name: 'Rebecca Yarrow', top_work: 'Tides', work_count: 3, readinglog_count: 12 },
        { key: 'OL7825177A', name: 'Rebecca Yarros', top_work: 'Iron Flame', work_count: 40, readinglog_count: 52000 },
        { key: 'OL6A', name: 'Yarros, Rebecca', work_count: 2, readinglog_count: 7 },
      ],
    })
    const hits = mergeAuthors([exact, prefix])
    expect(hits).toEqual([
      { key: 'OL7825177A', name: 'Rebecca Yarros', top_work: 'Iron Flame', works: 40 },
      { key: 'OL5A', name: 'Rebecca Yarrow', top_work: 'Tides', works: 3 },
    ])
  })

  it('dedupes by name key: the entry with the most readers wins (then works, then the first), a clean spelling is shown', () => {
    const hits = mergeAuthors([
      fromOpenLibraryAuthors({
        docs: [
          { key: 'OL1A', name: 'Hoover, Colleen', top_work: 'Ugly Love', work_count: 20, readinglog_count: 500 },
          { key: 'OL2A', name: 'Colleen Hoover', top_work: 'Verity', work_count: 9, readinglog_count: 100 },
          { key: 'OL3A', name: 'Thomas Mann', top_work: 'A', work_count: 5, readinglog_count: 10 },
          { key: 'OL4A', name: 'mann, thomas', top_work: 'B', work_count: 8, readinglog_count: 10 },
          { key: 'OL5A', name: 'Ann Leckie', top_work: 'C', work_count: 6, readinglog_count: 10 },
          { key: 'OL6A', name: 'Leckie Ann', top_work: 'D', work_count: 6, readinglog_count: 10 },
        ],
      }),
    ])
    expect(hits).toEqual([
      // The data of the most-read entry, the name of the one without a comma.
      { key: 'OL1A', name: 'Colleen Hoover', top_work: 'Ugly Love', works: 20 },
      { key: 'OL4A', name: 'Thomas Mann', top_work: 'B', works: 8 },
      { key: 'OL5A', name: 'Ann Leckie', top_work: 'C', works: 6 },
    ])
  })

  it('at most eight', () => {
    const docs = Array.from({ length: 15 }, (_, i) => ({ key: `OL${i + 1}A`, name: `Autor Nummer${String.fromCharCode(97 + i)}`, work_count: 5, readinglog_count: i }))
    const hits = mergeAuthors([fromOpenLibraryAuthors({ docs })])
    expect(hits).toHaveLength(8)
    expect(hits[0]!.key).toBe('OL15A')
  })

  it('garbage in, an empty list out', () => {
    for (const garbage of [null, undefined, 42, 'x', {}, { docs: 'no' }, { docs: [null, 7, 'x', []] }, []]) {
      expect(fromOpenLibraryAuthors(garbage)).toEqual([])
    }
    expect(mergeAuthors([])).toEqual([])
    expect(mergeAuthors([[], []])).toEqual([])
  })
})

// ----------------------------------------------------------- the function

const FUNCTION_PATH = fileURLToPath(new URL('../../supabase/functions/books/index.ts', import.meta.url))

const hasDeno = await new Promise<boolean>((resolve) => {
  const probe = spawn('deno', ['--version'], { stdio: 'ignore' })
  probe.on('error', () => resolve(false))
  probe.on('exit', (code) => resolve(code === 0))
})
if (!hasDeno) console.warn('books-authors: the function part is skipped (no `deno` on the PATH).')

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createNetServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })

describe.skipIf(!hasDeno)('the function’s author mode, against an Open Library stub', () => {
  const asked: Array<{ path: string; query: Record<string, string>; headers: IncomingMessage['headers'] }> = []
  let stub: Server
  let fn: ChildProcess
  let fnUrl = ''
  let wanda: Member

  beforeAll(async () => {
    stub = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://stub')
      asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers })
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      const q = url.searchParams.get('q') ?? ''
      if (url.pathname !== '/openlibrary/search/authors.json') return send(404, {})
      if (q.includes('kaputt')) return send(500, {})
      if (q.includes('zuviele')) return send(429, {})
      if (q === 'colleen hoover') return send(200, OL_COLLEEN)
      if (q === 'rebecca yar*') {
        return send(200, { docs: [{ key: 'OL7825177A', name: 'Rebecca Yarros', top_work: 'Iron Flame', work_count: 40, readinglog_count: 52000 }] })
      }
      if (q === 'sarah j*') return send(200, OL_SARAH)
      send(200, { docs: [] })
    })
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve))
    const stubPort = (stub.address() as { port: number }).port

    const port = await freePort()
    fnUrl = `http://127.0.0.1:${port}`
    fn = spawn('deno', ['run', '--allow-net', '--allow-env', '--no-lock', FUNCTION_PATH], {
      env: {
        ...process.env,
        DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`,
        SUPABASE_URL: stack.url,
        SUPABASE_ANON_KEY: stack.anonKey,
        BOOKS_OPENLIBRARY_BASE: `http://127.0.0.1:${stubPort}/openlibrary`,
        BOOKS_ANSWER_MS: '600000',
      },
      stdio: 'ignore',
    })
    for (let i = 0; i < 100; i++) {
      const up = await fetch(fnUrl, { method: 'OPTIONS' }).then((r) => r.status === 204).catch(() => false)
      if (up) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    // In the wizard: signed up, the profile not complete yet.
    wanda = await signUpMember('Wanda Wizard')
  }, 60_000)

  afterAll(async () => {
    fn?.kill()
    await new Promise<void>((resolve) => stub?.close(() => resolve()))
  })

  const tokenOf = async (member: Member) => (await member.client.auth.getSession()).data.session!.access_token
  const post = async (member: Member | null, body: unknown) =>
    fetch(fnUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: stack.anonKey,
        ...(member ? { Authorization: `Bearer ${await tokenOf(member)}` } : {}),
      },
      body: JSON.stringify(body),
    })
  const authors = async (author: unknown) => (await (await post(wanda, { author })).json()) as { items: unknown[] }

  it('answers with names, cleaned and ranked, from one request when the exact words are enough', async () => {
    asked.length = 0
    const res = await post(wanda, { author: 'colleen hoover' })
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    const { items } = (await res.json()) as { items: Array<Record<string, unknown>> }
    expect(items[0]).toEqual({ key: 'OL7315784A', name: 'Colleen Hoover', top_work: 'It Ends with Us', works: 142 })
    expect(items.map((i) => i.key)).toEqual(['OL7315784A', 'OL8000004A', 'OL8000003A', 'OL8000002A'])
    expect(asked).toHaveLength(1)
    expect(asked[0]!.query).toEqual({ q: 'colleen hoover', limit: '20', fields: 'key,name,top_work,work_count,readinglog_count' })
    expect(asked[0]!.headers['user-agent']).toContain('book search')
    // Nothing of the member reaches Open Library.
    expect(JSON.stringify(asked[0]!.headers)).not.toContain(wanda.id)
    expect(asked[0]!.headers.authorization).toBeUndefined()
  })

  it('asks the prefix as well when fewer than three useful names came back, and merges', async () => {
    asked.length = 0
    expect(await authors('rebecca yar')).toEqual({
      items: [{ key: 'OL7825177A', name: 'Rebecca Yarros', top_work: 'Iron Flame', works: 40 }],
    })
    expect(asked.map((a) => a.query.q)).toEqual(['rebecca yar', 'rebecca yar*'])
    asked.length = 0
    const { items } = (await authors('sarah j')) as { items: Array<{ name: string }> }
    expect(asked.map((a) => a.query.q)).toEqual(['sarah j', 'sarah j*'])
    expect(items.map((i) => i.name)).toEqual(['Sarah J. Maas', 'Sarah Jio', 'Sarah J. Mason', 'Sarah Jane Smith'])
  })

  it('remembers an answer: the same words again, in any case and spacing, ask nobody', async () => {
    asked.length = 0
    const first = await authors('Colleen   HOOVER')
    expect(asked).toEqual([])
    expect((first.items[0] as { name: string }).name).toBe('Colleen Hoover')
    expect(await authors('colleen hoover')).toEqual(first)
    expect(asked).toEqual([])
  })

  it('a failing Open Library is an empty list, never an error, asked once per query and not remembered', async () => {
    asked.length = 0
    const res = await post(wanda, { author: 'kaputt autor' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ items: [] })
    // The words as typed failed: the prefix is not tried on top (two waits, two hits on a failing source).
    expect(asked.map((a) => a.query.q)).toEqual(['kaputt autor'])
    asked.length = 0
    expect(await authors('kaputt autor')).toEqual({ items: [] })
    expect(asked.length).toBe(1)
  })

  it('a query under two characters, or without words, asks nobody', async () => {
    asked.length = 0
    for (const author of ['', ' a ', '***', 42, null]) expect(await authors(author)).toEqual({ items: [] })
    expect(asked).toEqual([])
  })

  it('caps the query like the other modes (120 characters)', async () => {
    asked.length = 0
    await authors(`${'x'.repeat(200)}`)
    expect(asked[0]!.query.q).toHaveLength(120)
  })

  it('answers nobody who is not signed in, nor a banned member', async () => {
    asked.length = 0
    const visitor = await post(null, { author: 'colleen hoover' })
    expect([401, 403]).toContain(visitor.status)
    // The anon key as the bearer is a visitor too: no session, no profile.
    const anon = await fetch(fnUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: stack.anonKey, Authorization: `Bearer ${stack.anonKey}` },
      body: JSON.stringify({ author: 'colleen hoover' }),
    })
    expect(anon.status).toBe(403)
    const banned = await signUpMember('Berta Gesperrt')
    await sql('update public.accounts set banned_at = now() where id = $1', [banned.id])
    expect((await post(banned, { author: 'colleen hoover' })).status).toBe(403)
    expect(asked).toEqual([])
  })

  // Last: after a 429 the function leaves Open Library alone for BOOKS_OPENLIBRARY_REST_MS (a minute), for every query.
  it('a 429 is asked once, then Open Library rests: the next query asks nobody and still answers an empty list', async () => {
    asked.length = 0
    expect(await authors('zuviele autor')).toEqual({ items: [] })
    expect(asked.map((a) => a.query.q)).toEqual(['zuviele autor'])
    asked.length = 0
    expect(await authors('anderer autor')).toEqual({ items: [] })
    expect(asked).toEqual([])
  })
})
