import { randomUUID } from 'node:crypto'
import { test, type BrowserContext, type Page } from '@playwright/test'
import { createChat } from '../app/data/chat'
import { createConnections } from '../app/data/connections'
import { createFeed } from '../app/data/feed'
import { createInbox } from '../app/data/inbox'
import { signInWithSession } from '../e2e/support/session'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sleep, stack } from '../tests/support/stack'

/**
 * How many requests the app sends to Supabase per member (r10, production saturated by the app's own volume):
 * three members signed in side by side, each in her own browser, counted per RPC / table / function while
 * they sit idle, while one of them walks the tabs and a chat, when they come back to the foreground, when
 * somebody else writes (the live channel's fan-out) and on a pull-to-refresh (a reload). Outside the e2e
 * suite and outside CI, like the other scripts here:
 *
 *   E2E_PORT=3176 TEST_DOMAIN=rpc-load-1.test pnpm exec playwright test -c playwright.guide.config.ts scripts/rpc-load.spec.ts
 *
 * Prints one table per phase; `RPC_LOAD_IDLE_MS` sets the idle phase (default a minute), `RPC_LOAD_TRACE=1` also
 * prints every request with its time. `RPC_LOAD_GROUP=1` adds a group (Anna, Bea and Dora, Bea has written five lines in it, after the
 * 1:1) to the scene: Friends' list then has a group row on top, Anna's walk opens the group's chat, Bea writes into it too. Needs the
 * app of docs/plans/groups.md G3 or later (`main` before it cannot read a group row): the baseline of that package is the run without.
 */

type Counts = Map<string, number>

function keyOf(url: string): string | null {
  const u = new URL(url)
  const path = u.pathname
  let m = /^\/rest\/v1\/rpc\/([^/?]+)/.exec(path)
  if (m) return `rpc ${m[1]}`
  m = /^\/rest\/v1\/([^/?]+)/.exec(path)
  if (m) return `rest ${m[1]}`
  m = /^\/functions\/v1\/([^/?]+)/.exec(path)
  if (m) return `fn ${m[1]}`
  m = /^\/storage\/v1\/object\/(sign|public|authenticated)?/.exec(path)
  if (m) return `storage ${m[1] ?? 'object'}`
  m = /^\/auth\/v1\/([^/?]+)/.exec(path)
  if (m) return `auth ${m[1]}`
  return null
}

type Client = { name: string; page: Page; context: BrowserContext; counts: Counts }

function track(name: string, page: Page, context: BrowserContext): Client {
  const counts: Counts = new Map()
  page.on('request', (request) => {
    const url = request.url()
    if (!url.includes(`:${new URL(stack.url).port}/`)) return
    if (request.method() === 'OPTIONS') return
    const key = keyOf(url)
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
    if (key && process.env.RPC_LOAD_TRACE) console.log(`${Date.now() % 100_000} ${name} ${key}`)
  })
  return { name, page, context, counts }
}

function report(phase: string, clients: Client[]) {
  const keys = [...new Set(clients.flatMap((c) => [...c.counts.keys()]))].sort()
  const rows = keys.map((k) => [k, ...clients.map((c) => String(c.counts.get(k) ?? 0))])
  const totals = ['TOTAL', ...clients.map((c) => String([...c.counts.values()].reduce((a, b) => a + b, 0)))]
  const header = ['', ...clients.map((c) => c.name)]
  const all = [header, ...rows, totals]
  const widths = header.map((_, i) => Math.max(...all.map((r) => r[i]!.length)))
  const line = (r: string[]) => r.map((cell, i) => (i ? cell.padStart(widths[i]!) : cell.padEnd(widths[i]!))).join('  ')
  console.log(`\n=== ${phase} ===\n${all.map(line).join('\n')}`)
  for (const c of clients) c.counts.clear()
}

/** The page thinks the app went to the background for `ms`, then came back (iOS: app switcher, lock screen). */
async function background(page: Page, ms: number) {
  await page.evaluate(() => {
    ;(window as unknown as { __hidden: boolean }).__hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pagehide'))
  })
  await sleep(ms)
  await page.evaluate(() => {
    ;(window as unknown as { __hidden: boolean }).__hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
  })
}

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

test('requests per member: idle, navigation, foreground, fan-out, reload', async ({ browser }) => {
  test.setTimeout(10 * 60_000)
  const idleMs = Number(process.env.RPC_LOAD_IDLE_MS ?? 60_000)

  const [anna, bea, cora, ...strangers] = await Promise.all(
    ['Anna Last', 'Bea Last', 'Cora Last', 'Dora Last', 'Eva Last'].map((n) => member(n)),
  )
  // Anna and Bea are friends with a chat; Cora asked Anna; Dora and Eva are strangers (suggestions).
  const asked = await createConnections(anna.client).request(bea.id)
  if (asked.error !== null) throw new Error(asked.error)
  const answered = await createConnections(bea.client).respond(asked.data.id!, true)
  if (answered.error !== null) throw new Error(answered.error)
  const cAsked = await createConnections(cora.client).request(anna.id)
  if (cAsked.error !== null) throw new Error(cAsked.error)
  const inbox = await createInbox(anna.client).inbox()
  if (inbox.error !== null) throw new Error(inbox.error)
  const conversationId = inbox.data.conversations[0]!.conversationId
  for (let i = 0; i < 5; i++) await createChat(bea.client).send(conversationId, `Hallo ${i}`, randomUUID())
  for (const m of [bea, ...strangers]) await createFeed(m.client).create(randomUUID(), 'all', `Ein Beitrag von ${m.name}`)
  // With a group: Dora becomes Anna's connection, and the three make a group in which Bea has written (newer than the 1:1).
  let groupId: string | null = null
  if (process.env.RPC_LOAD_GROUP) {
    const dora = strangers[0]!
    const dAsked = await createConnections(anna.client).request(dora.id)
    if (dAsked.error !== null) throw new Error(dAsked.error)
    const dAnswered = await createConnections(dora.client).respond(dAsked.data.id!, true)
    if (dAnswered.error !== null) throw new Error(dAnswered.error)
    const made = await anna.client.rpc('create_group', { p_title: 'Lastrunde', p_members: [bea.id, dora.id], p_client_id: randomUUID() })
    if (made.error) throw new Error(made.error.message)
    groupId = made.data as string
    for (let i = 0; i < 5; i++) await createChat(bea.client).send(groupId, `Gruppe ${i}`, randomUUID())
  }

  const clients: Client[] = []
  for (const [name, m] of [
    ['anna', anna],
    ['bea', bea],
    ['cora', cora],
  ] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' })
    const page = await context.newPage()
    await page.addInitScript(() => {
      ;(window as unknown as { __hidden: boolean }).__hidden = false
      Object.defineProperty(document, 'visibilityState', {
        get: () => ((window as unknown as { __hidden: boolean }).__hidden ? 'hidden' : 'visible'),
      })
      Object.defineProperty(document, 'hidden', { get: () => (window as unknown as { __hidden: boolean }).__hidden })
    })
    await signInWithSession(page, m)
    clients.push(track(name, page, context))
  }
  const [a] = clients

  // 1. Cold start (what a pull-to-refresh costs too): open the Feed, let the idle preload and the cold-start resync run.
  await Promise.all(clients.map((c) => c.page.goto('/feed')))
  await sleep(15_000)
  report('cold start on /feed (15 s)', clients)

  // 2. Idle on the Feed.
  await sleep(idleMs)
  report(`idle on /feed (${idleMs / 1000} s)`, clients)

  // 3. Anna walks: Friends, the chat with Bea, back, Feed, Profil, Karte, Friends. The others sit on the Feed.
  const tab = async (key: string) => {
    await a!.page.getByTestId(`tabs.${key}`).click()
    await sleep(3_000)
  }
  await tab('inbox')
  const firstChat = groupId
    ? a!.page.locator('[data-testid="inbox.groups"] [data-testid="inbox.conversation"]').first()
    : a!.page.getByTestId('inbox.conversation').first()
  await firstChat.click()
  await sleep(3_000)
  await a!.page.goBack()
  await sleep(3_000)
  await tab('feed')
  await tab('profil')
  await tab('karte')
  await tab('inbox')
  report('anna walks 7 screens (~21 s)', clients)

  // 4. Everybody comes back to the foreground after 5 s away.
  await Promise.all(clients.map((c) => background(c.page, 5_000)))
  await sleep(5_000)
  report('foreground after 5 s away (+5 s)', clients)

  // 5. Fan-out: Bea writes Anna, and posts on the Feed.
  await createChat(bea.client).send(conversationId, 'Bist du da?', randomUUID())
  if (groupId) await createChat(bea.client).send(groupId, 'Und ihr?', randomUUID())
  await createFeed(bea.client).create(randomUUID(), 'all', 'Noch ein Beitrag')
  await sleep(10_000)
  report('bea writes anna + posts (10 s)', clients)

  // 6. Pull-to-refresh: a reload of Anna's Friends.
  await a!.page.reload()
  await sleep(10_000)
  report('anna reloads /friends (10 s)', clients)

  for (const c of clients) await c.context.close()
})
