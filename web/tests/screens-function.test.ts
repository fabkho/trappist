import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createMembers } from '../app/data/members'
import { createProfile } from '../app/data/profile'
import { createScreenSearch } from '../app/data/screenSearch'
import { NO_MORE } from '../app/data/more'
import { completeMember, signUpMember, type Member } from './support/member'
import { serviceRoleKey, sleep, sql, stack } from './support/stack'

/**
 * The Edge Function `screens` (supabase/functions/screens) and the app's side of it: the search, the posters, the
 * poster kept in our bucket, and the operator's backfill and refresh. The function runs for real, as a Deno
 * process of its own on port 3121 (the stack's edge runtime is not needed), against a TMDB stub that this file
 * serves; the member's client is pointed at it. Without `deno` the file is skipped and says why. The live TMDB is
 * never asked.
 */

const PORT = 3121
const FUNCTION_URL = `http://127.0.0.1:${PORT}`
const TOKEN = 'stub-read-access-token'
/** The database's monthly refresh sends it in `x-refresh-secret` (SCREENS_REFRESH_SECRET of the function). */
const REFRESH_SECRET = 'stub-refresh-secret'
const COVER = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const tag = Math.random().toString(36).slice(2, 8)

const FLEABAG = { media_type: 'tv', id: 67070, name: 'Fleabag', original_name: 'Fleabag', first_air_date: '2016-07-21', poster_path: `/flea${tag}.jpg` }
const DUNE = { media_type: 'movie', id: 438631, title: 'Dune', original_title: 'Dune', release_date: '2021-09-15', poster_path: `/dune${tag}.jpg` }
const ENGLISH_ONLY = { media_type: 'tv', id: 5555, name: 'Only English', original_name: 'Only English', first_air_date: '2010-01-01', poster_path: null }

const deno = spawnSync('deno', ['--version']).status === 0

describe.skipIf(!deno)('the function, against a TMDB stub', () => {
  const asked: Array<{ path: string; query: Record<string, string>; headers: IncomingMessage['headers'] }> = []
  /** Entries the stub's detail endpoint knows: id → name (404 for the rest). */
  const details = new Map<number, string>()
  let stub: Server
  let child: ChildProcess
  let output = ''
  let dora: Member
  let viewer: Member

  beforeAll(async () => {
    stub = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://stub')
      asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers })
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (req.headers.authorization !== `Bearer ${TOKEN}` && url.pathname.startsWith('/3/')) return send(401, {})
      if (url.pathname.startsWith('/t/p/')) {
        if (url.pathname.endsWith('/missing.jpg')) return send(404, {})
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': COVER.length })
        return res.end(COVER)
      }
      const detail = url.pathname.match(/^\/3\/(tv|movie)\/(\d+)$/)
      if (detail) {
        const name = details.get(Number(detail[2]))
        return name
          ? send(200, { id: Number(detail[2]), name, title: name, original_name: name, first_air_date: '2016-07-21', release_date: '2016-07-21', poster_path: `/new${tag}.jpg` })
          : send(404, {})
      }
      if (url.pathname === '/3/search/multi') {
        const q = url.searchParams.get('query') ?? ''
        const language = url.searchParams.get('language')
        if (/^kaputt/i.test(q)) return send(500, {})
        if (/^fleabag/i.test(q)) {
          return send(200, { results: [FLEABAG, { media_type: 'person', id: 9, name: 'Phoebe Waller-Bridge' }, DUNE] })
        }
        if (/^nur englisch/i.test(q)) return send(200, { results: language === 'en-US' ? [ENGLISH_ONLY] : [] })
        // The backfill's titles: the entry that has the title it was asked for.
        if (q.startsWith('0 Rückfüll')) {
          return send(200, { results: [{ media_type: 'tv', id: 777000, name: q, original_name: q, first_air_date: '2019-03-01', poster_path: `/back${tag}.jpg` }] })
        }
        return send(200, { results: [] })
      }
      send(404, {})
    })
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve))
    const stubUrl = `http://127.0.0.1:${(stub.address() as { port: number }).port}`
    child = spawn('deno', ['run', '-A', '--no-lock', fileURLToPath(new URL('../../supabase/functions/screens/index.ts', import.meta.url))], {
      env: {
        ...process.env,
        DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORT}`,
        TMDB_TOKEN: TOKEN,
        TMDB_BASE: stubUrl,
        TMDB_IMAGE_BASE: stubUrl,
        TMDB_ANSWER_MS: '0',
        SUPABASE_URL: stack.url,
        SUPABASE_ANON_KEY: stack.anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey(),
        SCREENS_REFRESH_SECRET: REFRESH_SECRET,
      },
    })
    child.stdout?.on('data', (chunk) => (output += chunk))
    child.stderr?.on('data', (chunk) => (output += chunk))
    for (let i = 0; i < 100; i++) {
      if (await fetch(FUNCTION_URL, { method: 'OPTIONS' }).then((r) => r.status === 204).catch(() => false)) break
      await sleep(100)
      if (i === 99) throw new Error(`the function did not start: ${output}`)
    }
    dora = await signUpMember('Dora Plakat')
    await completeMember(dora)
    viewer = await signUpMember('Willi Viewer')
    await completeMember(viewer)
    // Her client asks our function (the app asks `${supabaseUrl}/functions/v1/screens`).
    for (const m of [dora, viewer]) (m.client as unknown as { functionsUrl: URL }).functionsUrl = new URL(`${FUNCTION_URL}/`)
  }, 30_000)

  afterAll(async () => {
    child?.kill()
    await new Promise<void>((resolve) => stub?.close(() => resolve()))
  })

  const tokenOf = async (member: Member) => (await member.client.auth.getSession()).data.session!.access_token
  const ask = async (token: string | null, init: RequestInit, query = '') =>
    fetch(`${FUNCTION_URL}/${query}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', apikey: stack.anonKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })
  const post = async (member: Member, body: unknown) => ask(await tokenOf(member), { method: 'POST', body: JSON.stringify(body) })
  const publicObject = (path: string) => fetch(`${stack.url}/storage/v1/object/public/covers/${path}`)

  it('answers nobody who is not signed in', async () => {
    expect((await ask(null, { method: 'POST', body: '{"q":"fleabag"}' })).status).toBe(403)
    // The anon key is no member either.
    expect((await ask(stack.anonKey, { method: 'POST', body: '{"q":"fleabag"}' })).status).toBe(403)
  })

  it('suggests films and series in German first, without people, and tells TMDB nothing of her', async () => {
    asked.length = 0
    const found = await createScreenSearch(dora.client).search('Fleabag')
    expect(found).toEqual([
      { tmdbId: 67070, kind: 'tv', title: 'Fleabag', year: 2016, poster: FLEABAG.poster_path },
      { tmdbId: 438631, kind: 'movie', title: 'Dune', year: 2021, poster: DUNE.poster_path },
    ])
    const call = asked.find((a) => a.path === '/3/search/multi')!
    expect(call.query).toMatchObject({ query: 'Fleabag', language: 'de-DE', include_adult: 'false' })
    expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`)
    for (const a of asked) {
      expect(JSON.stringify(a)).not.toContain(dora.id)
      expect(JSON.stringify(a)).not.toContain(await tokenOf(dora))
    }
  })

  it('asks in English when German has nothing, and says nothing when TMDB fails', async () => {
    asked.length = 0
    const found = await createScreenSearch(dora.client).search('Nur Englisch')
    expect(found).toEqual([{ tmdbId: 5555, kind: 'tv', title: 'Only English', year: 2010, poster: null }])
    expect(asked.filter((a) => a.path === '/3/search/multi').map((a) => a.query.language)).toEqual(['de-DE', 'en-US'])
    expect(await createScreenSearch(dora.client).search('Kaputt')).toEqual([])
    expect((await (await post(dora, { q: 'Kaputt' })).json()).items).toEqual([])
    expect((await (await post(dora, { q: 'x' })).json()).items).toEqual([])
  })

  it('streams a poster through itself, only from TMDB\'s image host and in a size it offers', async () => {
    const token = await tokenOf(dora)
    asked.length = 0
    const res = await ask(token, { method: 'GET' }, `?poster=${encodeURIComponent(FLEABAG.poster_path)}&size=w154`)
    expect(res.status).toBe(200)
    expect(Buffer.from(await res.arrayBuffer())).toEqual(COVER)
    expect(asked.map((a) => a.path)).toEqual([`/t/p/w154${FLEABAG.poster_path}`])
    for (const bad of ['?poster=https://evil.example/x.jpg', `?poster=${encodeURIComponent('/../x.jpg')}`, '?poster=/abcd.jpg&size=original', '']) {
      expect((await ask(token, { method: 'GET' }, bad)).status).toBe(400)
    }
    expect((await ask(token, { method: 'GET' }, '?poster=/missing.jpg&size=w154')).status).toBe(404)
    // Through the data layer: an object URL for the suggestion list.
    const poster = createScreenSearch(dora.client).poster
    expect(await poster('/missing.jpg')).toBeNull()
  })

  it('answers the posters of a whole list in one call, in order, and the preflight may be kept a day', async () => {
    asked.length = 0
    const res = await post(dora, { posters: [FLEABAG.poster_path, '/missing.jpg', 'https://evil.example/x.jpg', FLEABAG.poster_path, DUNE.poster_path], size: 'w154' })
    expect(res.status).toBe(200)
    const { posters } = (await res.json()) as { posters: (string | null)[] }
    // Distinct, allowed paths only; one entry each, in the order asked (the duplicate and the foreign host are dropped).
    expect(posters).toHaveLength(4)
    expect(Buffer.from(posters[0]!, 'base64')).toEqual(COVER)
    expect(posters[1]).toBeNull()
    expect(posters[2]).toBeNull()
    expect(Buffer.from(posters[3]!, 'base64')).toEqual(COVER)
    expect(asked.map((a) => a.path).sort()).toEqual([`/t/p/w154${DUNE.poster_path}`, `/t/p/w154${FLEABAG.poster_path}`, '/t/p/w154/missing.jpg'].sort())
    // The same checks as every other call: no member, no batch.
    expect((await ask(null, { method: 'POST', body: JSON.stringify({ posters: ['/a.jpg'] }) })).status).toBe(403)
    expect((await ask(stack.anonKey, { method: 'POST', body: JSON.stringify({ posters: ['/a.jpg'] }) })).status).toBe(403)
    // Through the data layer: one call for the list.
    const posterOf = createScreenSearch(dora.client).poster
    expect(await Promise.all([posterOf(FLEABAG.poster_path), posterOf(DUNE.poster_path)])).toEqual([expect.stringMatching(/^blob:/), expect.stringMatching(/^blob:/)])
    const preflight = await fetch(FUNCTION_URL, { method: 'OPTIONS' })
    expect(preflight.headers.get('access-control-max-age')).toBe('86400')
  })

  it('keeps the poster of a picked suggestion in our bucket, at the size the shelves need, once', async () => {
    asked.length = 0
    const first = await (await post(dora, { store: FLEABAG.poster_path })).json()
    expect(first.poster).toMatch(/^screens\/[0-9a-f]{32}\.jpg$/)
    expect(asked.map((a) => a.path)).toEqual([`/t/p/w342${FLEABAG.poster_path}`])
    const object = await publicObject(first.poster)
    expect(object.status).toBe(200)
    expect(Buffer.from(await object.arrayBuffer())).toEqual(COVER)
    // The same picture is one file, however often it is picked.
    expect((await (await post(viewer, { store: FLEABAG.poster_path })).json()).poster).toBe(first.poster)
    // What is no poster path of TMDB's, or has none, is kept as nothing.
    expect(await (await post(dora, { store: 'https://evil.example/x.jpg' })).json()).toEqual({ poster: null })
    expect(await (await post(dora, { store: '/missing.jpg' })).json()).toEqual({ poster: null })
  })

  it('saves picked suggestions with our copy of their posters, and others see them with her sheet and her export', async () => {
    const profile = createProfile(dora.client)
    const typed = `Selbst getippt ${tag}`
    const saved = await profile.setMore({
      ...NO_MORE,
      screens: [
        { title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016, posterSource: FLEABAG.poster_path },
        { title: 'Dune', kind: 'movie', tmdbId: 438631, year: 2021, posterSource: DUNE.poster_path },
        { title: typed },
      ],
    })
    expect(saved).toEqual({ error: null, field: null })
    const own = (await profile.getOwnProfile()).data!
    expect(own.more.screens.map((s) => [s.title, s.kind, s.tmdbId, s.year])).toEqual([
      ['Fleabag', 'tv', 67070, 2016],
      ['Dune', 'movie', 438631, 2021],
      [typed, null, null, null],
    ])
    const [fleabag, dune, none] = own.more.screens.map((s) => s.cover)
    expect(fleabag).toMatch(/\/storage\/v1\/object\/public\/covers\/screens\/[0-9a-f]{32}\.jpg$/)
    expect(dune).not.toBe(fleabag)
    expect(none).toBeNull()
    expect((await fetch(fleabag!)).status).toBe(200)

    // Saved again as the form sends it (no poster source): the posters stay with their entries, reordered or not.
    await profile.setMore({ ...NO_MORE, screens: [{ title: typed }, { title: 'Dune', kind: 'movie', tmdbId: 438631, year: 2021 }, { title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016 }] })
    expect((await profile.getOwnProfile()).data!.more.screens.map((s) => s.cover)).toEqual([null, dune, fleabag])

    // Another member's sheet and her export.
    const sheet = (await createMembers(viewer.client).getMemberProfile(dora.id)).data!
    expect(sheet.more.screens.map((s) => s.cover)).toEqual([null, dune, fleabag])
    const exported = (await dora.client.rpc('export_my_data')).data
    expect(exported.screens.map((s: { title: string; tmdb_id: number | null }) => [s.title, s.tmdb_id])).toEqual([[typed, null], ['Dune', 438631], ['Fleabag', 67070]])
    expect(exported.profile.top_screen_covers).toEqual([null, dune!.split('/covers/')[1], fleabag!.split('/covers/')[1]])
  })

  it('refreshes on the shared secret of the monthly job, and on nothing else of it', async () => {
    const pia = await signUpMember('Pia Punktlich')
    await completeMember(pia)
    const title = `Frisch ${tag}`
    const others = [`Zwei ${tag}`, `Drei ${tag}`]
    expect(await createProfile(pia.client).setMore({ ...NO_MORE, screens: [{ title }, { title: others[0]! }, { title: others[1]! }] })).toEqual({ error: null, field: null })
    // The first one looked at 200 days ago (due), with a TMDB entry the stub knows under another name now.
    await sql("update public.screens set kind = 'tv', tmdb_id = 777001, year = 2001, tmdb_checked_at = now() - interval '200 days' where profile_id = $1 and position = 1", [pia.id])
    details.set(777001, `Gleich neu ${tag}`)
    const scheduled = (body: unknown, secret?: string) =>
      fetch(`${FUNCTION_URL}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(secret === undefined ? {} : { 'x-refresh-secret': secret }) },
        body: JSON.stringify(body),
      })

    // No secret, a wrong one, the secret for another call, a member's search: none of them is the job.
    expect((await scheduled({ refresh: { limit: 100 } })).status).toBe(403)
    expect((await scheduled({ refresh: { limit: 100 } }, 'stub-refresh-secreT')).status).toBe(403)
    expect((await scheduled({ backfill: { limit: 2 } }, REFRESH_SECRET)).status).toBe(403)
    expect((await scheduled({ q: 'Fleabag' }, REFRESH_SECRET)).status).toBe(403)
    const titles = () => sql<{ title: string }>('select title from public.screens where profile_id = $1 order by position', [pia.id])
    expect(await titles()).toEqual([{ title }, { title: others[0]! }, { title: others[1]! }])

    // The job's call: no JWT, the secret, and the entry is asked for again.
    const answer = await scheduled({ refresh: { limit: 100 } }, REFRESH_SECRET)
    expect(answer.status).toBe(200)
    expect((await answer.json()).entries).toMatchObject({ refreshed: expect.any(Number), failed: 0 })
    expect(await titles()).toEqual([{ title: `Gleich neu ${tag}` }, { title: others[0]! }, { title: others[1]! }])
  })

  it('does the backfill and the refresh for the operator only', async () => {
    // Titles that sort before every other typed one (digits), so a round of two is these two and nobody else's.
    const found = `0 Rückfüll ${tag}`
    const unknown = `0 Stumm ${tag}`
    const bea = await signUpMember('Bea Backfill')
    await completeMember(bea)
    expect(await createProfile(bea.client).setMore({ ...NO_MORE, screens: [{ title: found }, { title: unknown }, { title: `Dritte ${tag}` }] })).toEqual({ error: null, field: null })
    const call = (token: string, body: unknown) => ask(token, { method: 'POST', body: JSON.stringify(body) })
    const row = async (title: string) =>
      (await sql<{ tmdb_id: number | null; kind: string | null; year: number | null; poster: string | null; checked: boolean }>(
        'select tmdb_id, kind, year, poster, tmdb_checked_at is not null as checked from public.screens where profile_id = $1 and title = $2',
        [bea.id, title],
      ))[0]!

    // A member's token is no key to it, nor is the anon key.
    for (const body of [{ backfill: { limit: 2 } }, { refresh: { limit: 2 } }]) {
      expect((await call(await tokenOf(bea), body)).status).toBe(403)
      expect((await call(stack.anonKey, body)).status).toBe(403)
    }
    expect((await row(found)).tmdb_id).toBeNull()

    const round = await (await call(serviceRoleKey(), { backfill: { limit: 2 } })).json()
    // One is a title TMDB knows, the other one it does not: that one stays typed and is left for the caller to skip.
    expect(round.screens).toMatchObject({ attached: 1, missing: 1, deferred: 0, next_offset: 1 })
    expect(await row(found)).toMatchObject({ tmdb_id: 777000, kind: 'tv', year: 2019, checked: true })
    expect((await row(found)).poster).toMatch(/^screens\/[0-9a-f]{32}\.jpg$/)
    expect(await row(unknown)).toMatchObject({ tmdb_id: null, poster: null, checked: false })

    // TMDB's six months: entries last fetched long ago are asked again; one TMDB no longer has is forgotten.
    details.set(777000, `Neu benannt ${tag}`)
    await sql("update public.screens set tmdb_checked_at = now() - interval '200 days' where profile_id = $1 and tmdb_id = 777000", [bea.id])
    const refreshed = await (await call(serviceRoleKey(), { refresh: { limit: 100 } })).json()
    expect(refreshed.entries).toMatchObject({ refreshed: 1, gone: 0, failed: 0 })
    expect(await sql<{ title: string }>('select title from public.screens where profile_id = $1 and tmdb_id = 777000', [bea.id])).toEqual([{ title: `Neu benannt ${tag}` }])
    details.delete(777000)
    await sql("update public.screens set tmdb_checked_at = now() - interval '200 days' where profile_id = $1 and tmdb_id = 777000", [bea.id])
    const gone = await (await call(serviceRoleKey(), { refresh: { limit: 100 } })).json()
    expect(gone.entries).toMatchObject({ gone: 1 })
    expect(await sql('select 1 from public.screens where profile_id = $1 and tmdb_id is null and title = $2', [bea.id, `Neu benannt ${tag}`])).toHaveLength(1)
  })
})
