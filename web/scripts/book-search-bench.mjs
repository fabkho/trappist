#!/usr/bin/env node
// Book search timings against the local stack with real upstreams (numbers in the PR "Buchsuche: schneller").
//   supabase functions serve --env-file <file with BOOKS_ANSWER_MS=0>   # repo root; so every call asks Apple and Open Library
//   node web/scripts/book-search-bench.mjs upstream   Apple and Open Library asked directly, plus the books_allowed roundtrip
//   node web/scripts/book-search-bench.mjs function   the function as a stream: when the first rows come, when it is complete
//   node web/scripts/book-search-bench.mjs legacy     the function as one answer (what it was); other queries, so none is warm
// Apple allows about 20 calls a minute from one address, so the script paces itself. Upstreams cache a query they
// have just answered (Apple answers it in 20 ms): every query is asked once, in one mode only.
import { execFileSync } from 'node:child_process'
import { appleSearchUrl, openLibrarySearchUrl } from '../../supabase/functions/books/catalog.ts'

const status = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' })
const val = (n) => status.match(new RegExp(`^${n}="?([^"\\n]+)"?$`, 'm'))?.[1]
const URL_ = val('API_URL') ?? 'http://127.0.0.1:54321'
const ANON = val('ANON_KEY')
const SERVICE = val('SERVICE_ROLE_KEY')
// Queries nobody asked lately (the upstreams answer a repeated one from their cache in 20 ms): change them for a new run.
const UPSTREAM = ['the night circus', 'stolz und vorurteil', 'brandon sanderson', 'das parfum', 'rebecca yarros', 'der alchemist', 'tote mädchen lügen nicht', 'sebastian fitzek', 'the seven husbands', 'normal people', 'kafka am strand', 'ken follett', 'emily henry', 'die nebel von avalon', 'agatha christie', 'der kleine prinz', 'ruth ware', 'bridgerton', 'madeline miller', 'tintenherz']
const STREAM = ['the song of achilles', 'victoria aveyard', 'der medicus', 'dark romance', 'haruki murakami', 'shades of magic', 'das schweigen der lämmer', 'ali hazelwood', 'gone girl', 'elena ferrante', 'die stadt der träumenden bücher', 'k. j. charles', 'verity', 'jojo moyes', 'der name der rose', 'sally rooney', 'ein ganzes halbes jahr', 'circe', 'andreas eschbach', 'little fires everywhere']
const LEGACY = ['the midnight library', 'kristin hannah', 'die tribute von panem', 'liane moriarty', 'der schwarm', 'neil gaiman', 'lucinda riley', 'good omens', 'cecelia ahern', 'das lied der krähen']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const UA = { 'User-Agent': 'Trappist book search bench (keepupwithnina@web.de)' }
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const p90 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)]
const summary = (name, a) => console.log(`${name.padEnd(28)} median ${median(a)} ms, p90 ${p90(a)} ms, max ${Math.max(...a)} ms`)

async function token() {
  const gen = await fetch(`${URL_}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', email: 'dev@trappist.local' }),
  }).then((r) => r.json())
  const res = await fetch(`${URL_}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'email', token_hash: gen.hashed_token }),
  }).then((r) => r.json())
  if (!res.access_token) throw new Error(`no session: ${JSON.stringify(res)}`)
  return res.access_token
}

async function timed(url, headers = {}) {
  const t0 = performance.now()
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) })
    await res.text()
    return Math.round(performance.now() - t0)
  } catch {
    return -1
  }
}

// One call of the function: when the first list with rows came in, and when the answer was complete.
async function viaFunction(jwt, q, stream) {
  const t0 = performance.now()
  const res = await fetch(`${URL_}/functions/v1/books`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(stream ? { q, stream: true } : { q }),
  })
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let firstRows = null
  let events = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    text += decoder.decode(value, { stream: true })
    const seen = (text.match(/\n\n/g) ?? []).length
    if (stream && seen > events && firstRows === null) firstRows = Math.round(performance.now() - t0)
    events = seen
  }
  const total = Math.round(performance.now() - t0)
  const last = stream ? JSON.parse(text.trim().split('\n\n').at(-1).slice(6)) : JSON.parse(text)
  return { first: firstRows ?? total, total, events: stream ? events : 1, items: last.items.length }
}

const mode = process.argv[2]
const jwt = await token()
if (mode === 'upstream') {
  const allowed = []
  for (let i = 0; i < 10; i++) {
    const t0 = performance.now()
    await fetch(`${URL_}/rest/v1/rpc/books_allowed`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.text())
    allowed.push(Math.round(performance.now() - t0))
  }
  console.log('books_allowed roundtrip:', allowed.join(' '))
  const apple = []
  const ol = []
  const slower = []
  for (const q of UPSTREAM) {
    const [a, o] = await Promise.all([timed(appleSearchUrl('https://itunes.apple.com', q)), timed(openLibrarySearchUrl('https://openlibrary.org', q), UA)])
    apple.push(a)
    ol.push(o)
    slower.push(Math.max(a, o))
    console.log(JSON.stringify({ q, apple: a, openLibrary: o }))
    await sleep(4000)
  }
  summary('books_allowed', allowed)
  summary('Apple', apple)
  summary('Open Library', ol)
  summary('both (slower of the two)', slower)
} else if (mode === 'function' || mode === 'legacy') {
  // `function`: the stream; its complete time is what the single answer waits for. `legacy`: the single answer itself.
  const stream = mode === 'function'
  const first = []
  const total = []
  for (const q of stream ? STREAM : LEGACY) {
    const got = await viaFunction(jwt, q, stream)
    first.push(got.first)
    total.push(got.total)
    console.log(JSON.stringify({ q, ...got }))
    await sleep(3200)
  }
  if (stream) summary('stream, first rows (Apple)', first)
  summary(stream ? 'stream, complete' : 'legacy, single answer', total)
} else {
  console.log('usage: book-search-bench.mjs upstream|function|legacy')
}
