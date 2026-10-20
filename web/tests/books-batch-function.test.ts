import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createBookSearch } from '../app/data/bookSearch'
import { completeMember, signUpMember, type Member } from './support/member'
import { serviceRoleKey, sleep, sql, stack } from './support/stack'

/**
 * The covers of a whole suggestion list in one call to the Edge Function `books` (`POST {covers: [...]}`,
 * web/AGENTS.md, "Edge Function calls"), and the cached preflight. The function runs for real, as a Deno process of its own
 * (port 3122; the stack's edge runtime is not needed) against a cover stub this file serves, so this runs without
 * `supabase functions serve`, unlike the rest of `books.test.ts`. Without `deno` the file is skipped.
 */

const PORT = 3122
const FUNCTION_URL = `http://127.0.0.1:${PORT}`
const COVER = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')

const deno = spawnSync('deno', ['--version']).status === 0

describe.skipIf(!deno)('the book function: covers in one call', () => {
  const asked: string[] = []
  let stub: Server
  let child: ChildProcess
  let base = ''
  let output = ''
  let wanda: Member

  beforeAll(async () => {
    stub = createServer((req, res) => {
      asked.push(req.url ?? '')
      if ((req.url ?? '').includes('/html')) {
        res.setHeader('content-type', 'text/html')
        res.end('<html>not a cover</html>')
        return
      }
      if ((req.url ?? '').includes('/missing')) {
        res.statusCode = 404
        res.end()
        return
      }
      res.setHeader('content-type', 'image/jpeg')
      res.end(COVER)
    })
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(stub.address() as { port: number }).port}`
    child = spawn('deno', ['run', '-A', '--no-lock', fileURLToPath(new URL('../../supabase/functions/books/index.ts', import.meta.url))], {
      env: {
        ...process.env,
        DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORT}`,
        BOOKS_APPLE_BASE: `${base}/apple`,
        BOOKS_OPENLIBRARY_BASE: `${base}/openlibrary`,
        BOOKS_COVERS_BASE: `${base}/covers`,
        SUPABASE_URL: stack.url,
        SUPABASE_ANON_KEY: stack.anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey(),
      },
    })
    child.stdout?.on('data', (chunk) => (output += chunk))
    child.stderr?.on('data', (chunk) => (output += chunk))
    for (let i = 0; i < 100; i++) {
      if (await fetch(FUNCTION_URL, { method: 'OPTIONS' }).then((r) => r.status === 204).catch(() => false)) break
      await sleep(100)
      if (i === 99) throw new Error(`the function did not start: ${output}`)
    }
    wanda = await signUpMember('Wanda Batch')
    await completeMember(wanda)
    // Her client asks our function (the app asks `${supabaseUrl}/functions/v1/books`).
    ;(wanda.client as unknown as { functionsUrl: URL }).functionsUrl = new URL(`${FUNCTION_URL}/`)
  }, 30_000)

  afterAll(async () => {
    child?.kill()
    await new Promise<void>((resolve) => stub?.close(() => resolve()))
  })

  const tokenOf = async (member: Member) => (await member.client.auth.getSession()).data.session!.access_token
  const ask = (token: string | null, body: unknown) =>
    fetch(FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: stack.anonKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })

  it('answers every cover of the list in order, from the cover hosts only', async () => {
    asked.length = 0
    const good = `${base}/covers/b/id/1-M.jpg`
    const res = await ask(await tokenOf(wanda), {
      covers: [good, 'https://example.com/cover.jpg', `${base}/covers/html`, good, `${base}/covers/missing`, `${base}/covers/b/id/2-M.jpg`],
    })
    expect(res.status).toBe(200)
    const { covers } = (await res.json()) as { covers: (string | null)[] }
    // The duplicate is dropped; a foreign host, a non-image and a 404 are null; one entry each, in the order asked.
    expect(covers).toHaveLength(5)
    expect(Buffer.from(covers[0]!, 'base64')).toEqual(COVER)
    expect(covers.slice(1, 4)).toEqual([null, null, null])
    expect(Buffer.from(covers[4]!, 'base64')).toEqual(COVER)
    expect(asked.filter((url) => url === '/covers/b/id/1-M.jpg')).toHaveLength(1)
    expect(asked.some((url) => url.includes('example.com'))).toBe(false)
  })

  it('carries at most eight and answers nothing for a malformed list', async () => {
    const token = await tokenOf(wanda)
    const many = Array.from({ length: 12 }, (_, n) => `${base}/covers/b/id/${100 + n}-M.jpg`)
    expect(((await (await ask(token, { covers: many })).json()) as { covers: unknown[] }).covers).toHaveLength(8)
    expect(await (await ask(token, { covers: 'nope' })).json()).toEqual({ covers: [] })
  })

  it('answers no one who is not a member in good standing', async () => {
    const good = `${base}/covers/b/id/1-M.jpg`
    expect((await ask(null, { covers: [good] })).status).toBe(403)
    expect((await ask(stack.anonKey, { covers: [good] })).status).toBe(403)
    const banned = await signUpMember('Berta Batch')
    await sql('update public.accounts set banned_at = now() where id = $1', [banned.id])
    expect((await ask(await tokenOf(banned), { covers: [good] })).status).toBe(403)
  })

  it('serves the covers of one moment through the data layer', async () => {
    asked.length = 0
    const search = createBookSearch(wanda.client)
    const urls = await Promise.all([1, 2, 3].map((n) => search.cover(`${base}/covers/b/id/${200 + n}-M.jpg`)))
    expect(urls.every((url) => url?.startsWith('blob:'))).toBe(true)
    expect(asked).toHaveLength(3)
  })

  it('lets the browser keep a preflight for a day (a preflight is an invocation too)', async () => {
    const res = await fetch(FUNCTION_URL, { method: 'OPTIONS' })
    expect(res.headers.get('access-control-max-age')).toBe('86400')
  })
})
