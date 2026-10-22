import { createPublicKey, randomUUID, verify } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { createPush } from '@/data/push'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { decryptPush, FakeBrowser, memoryStorage, type FakeSubscription } from './support/push'
import { sql, stack } from './support/stack'

/**
 * The whole server path of Web Push (#18), for real: a member's device is a
 * capture server on this machine (reached from the Edge Runtime container as
 * host.docker.internal) with keys this test made; a message sent through the
 * app's RPC makes the database write an event, pg_net hand it to the Edge
 * Function `push`, and the function encrypt and sign a push to that address.
 * The test decrypts it as the phone would and reads what it says.
 *
 * Needs the function served with the local secrets (README, "Push
 * notifications locally"):
 *   supabase functions serve --env-file /tmp/trappist-push-local-secrets
 * Without it (or without the file, PUSH_LOCAL_SECRETS moves it) the file is
 * skipped and says why.
 */

const SECRETS_FILE = process.env.PUSH_LOCAL_SECRETS || '/tmp/trappist-push-local-secrets'
const secrets = existsSync(SECRETS_FILE)
  ? Object.fromEntries(
      readFileSync(SECRETS_FILE, 'utf8')
        .split('\n')
        .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => m !== null)
        .map((m) => [m[1], m[2]]),
    )
  : {}
const VAPID_PUBLIC_KEY = secrets.VAPID_PUBLIC_KEY ?? ''
const WEBHOOK_SECRET = secrets.PUSH_WEBHOOK_SECRET ?? ''

const functionServed = await fetch(`${stack.url}/functions/v1/push`, { method: 'POST', body: '{}' })
  .then((r) => r.status === 401)
  .catch(() => false)
const ready = functionServed && VAPID_PUBLIC_KEY !== '' && WEBHOOK_SECRET !== ''
if (!ready) {
  console.warn(
    `push-delivery: skipped (function served: ${functionServed}, secrets in ${SECRETS_FILE}: ${VAPID_PUBLIC_KEY !== ''}). ` +
      'Run `supabase functions serve --env-file /tmp/trappist-push-local-secrets` (README).',
  )
}

// ------------------------------------------------------------- the device

type Captured = { headers: IncomingMessage['headers']; body: Buffer; path: string }

let server: Server
let port = 0
/** What the "push service" answers next. */
let answer = 201
const captured: Captured[] = []
const waiting: Array<(c: Captured) => void> = []

function nextPush(timeoutMs = 20_000): Promise<Captured> {
  const already = captured.shift()
  if (already) return Promise.resolve(already)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No push arrived at the capture server')), timeoutMs)
    waiting.push((c) => {
      clearTimeout(timer)
      resolve(c)
    })
  })
}

async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, timeoutMs = 20_000): Promise<T> {
  const end = Date.now() + timeoutMs
  for (;;) {
    const value = await read()
    if (ok(value) || Date.now() > end) return value
    await new Promise((r) => setTimeout(r, 250))
  }
}

beforeAll(async () => {
  if (!ready) return
  server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const c = { headers: req.headers, body: Buffer.concat(chunks), path: req.url ?? '' }
      res.writeHead(answer).end()
      const w = waiting.shift()
      if (w) w(c)
      else captured.push(c)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve))
  port = (server.address() as AddressInfo).port
  // The local values seed.sql writes, for a stack that was set up before they existed.
  await sql(`
    select vault.create_secret('http://kong:8000/functions/v1/push', 'push_function_url')
     where not exists (select 1 from vault.secrets where name = 'push_function_url');
  `)
  await sql(`
    select vault.create_secret('local-push-webhook-secret', 'push_webhook_secret')
     where not exists (select 1 from vault.secrets where name = 'push_webhook_secret');
  `)
})

afterAll(async () => {
  // The edge runtime keeps its connections to the capture server open; close them, or close() waits for them.
  server?.closeAllConnections()
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
})

// ------------------------------------------------------------- checking

/** RFC 8292: `vapid t=<JWT>, k=<public key>`; the JWT is ES256 over the push service's origin. */
function checkVapid(authorization: string | undefined) {
  const match = authorization?.match(/^vapid t=([^,\s]+),\s*k=([A-Za-z0-9_-]+)$/)
  expect(match, `Authorization: ${authorization}`).not.toBeNull()
  const [, jwt, k] = match!
  expect(k).toBe(VAPID_PUBLIC_KEY)
  const [header, claims, signature] = jwt!.split('.')
  expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toMatchObject({ alg: 'ES256' })
  const raw = Buffer.from(k!, 'base64url')
  const key = createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') },
    format: 'jwk',
  })
  const valid = verify('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))
  expect(valid, 'the VAPID signature checks out with the public key').toBe(true)
  const body = JSON.parse(Buffer.from(claims!, 'base64url').toString())
  expect(body.aud).toBe(`http://host.docker.internal:${port}`)
  expect(body.sub).toBe('mailto:keepupwithnina@web.de')
  const now = Math.floor(Date.now() / 1000)
  expect(body.exp).toBeGreaterThan(now)
  expect(body.exp).toBeLessThanOrEqual(now + 24 * 3600)
}

async function deviceOf(member: Member): Promise<FakeSubscription> {
  const browser = new FakeBrowser(`http://host.docker.internal:${port}/push`)
  const push = createPush(member.client, {
    publicKey: VAPID_PUBLIC_KEY,
    platform: browser.platform(),
    storage: memoryStorage(),
    memberId: member.id,
  })
  const result = await push.enable()
  if (result.error !== null) throw new Error(`Fixture could not switch push on: ${result.error}`)
  return browser.subscription!
}

// ------------------------------------------------------------------ flows

describe.skipIf(!ready)('a push, from the database to the device', () => {
  let ida: Member
  let mona: Member
  let conversation: string
  let device: FakeSubscription

  beforeAll(async () => {
    ida = await signUpMember('Ida Senderin')
    mona = await signUpMember('Mona Empfängerin')
    await completeMember(ida)
    await completeMember(mona)
    conversation = await connectMembers(ida, mona)
    device = await deviceOf(mona)
  }, 120_000)

  it('a message arrives encrypted and signed, and says who wrote, not what', async () => {
    answer = 201
    const sent = await createChat(ida.client).send(conversation, 'Streng geheimer Text über Middlemarch', randomUUID())
    expect(sent.error).toBeNull()

    const push = await nextPush()
    expect(push.path).toBe(new URL(device.endpoint).pathname)
    expect(push.headers['content-encoding']).toBe('aes128gcm')
    expect(push.headers['ttl']).toBe('86400')
    expect(push.headers['urgency']).toBe('high')
    checkVapid(push.headers['authorization'])
    expect(push.body.toString('latin1')).not.toContain('Middlemarch')

    const { plaintext } = decryptPush(push.body, device)
    expect(JSON.parse(plaintext)).toEqual({
      kind: 'message',
      title: 'Neue Nachricht',
      body: 'Ida hat dir geschrieben.',
      url: `/inbox/${conversation}`,
      tag: `chat:${conversation}`,
    })
    expect(plaintext).not.toContain('Middlemarch')

    const [event] = await until(
      () => sql<{ sent_at: string | null; error: string | null }>(
        `select sent_at, error from public.push_events where recipient = $1 and kind = 'message' order by created_at desc limit 1`,
        [mona.id],
      ),
      (rows) => rows[0]?.sent_at != null,
    )
    expect(event).toMatchObject({ error: null })
    expect(event!.sent_at).not.toBeNull()
  }, 60_000)

  it('a request arrives for the member asked and opens the inbox', async () => {
    answer = 201
    const lena = await signUpMember('Lena Fragende')
    await completeMember(lena)
    const asked = await createConnections(lena.client).request(mona.id)
    expect(asked.error).toBeNull()

    const push = await nextPush()
    expect(JSON.parse(decryptPush(push.body, device).plaintext)).toEqual({
      kind: 'request',
      title: 'Neue Anfrage',
      body: 'Lena möchte sich mit dir verbinden.',
      url: '/inbox',
      tag: 'request',
    })
    expect(push.headers['urgency']).toBe('normal')
  }, 90_000)

  it('a device the push service no longer knows (410) is forgotten', async () => {
    answer = 410
    const sent = await createChat(ida.client).send(conversation, 'Bist du noch da?', randomUUID())
    expect(sent.error).toBeNull()
    await nextPush()

    const rows = await until(
      () => sql('select 1 from public.push_subscriptions where endpoint = $1', [device.endpoint]),
      (r) => r.length === 0,
    )
    expect(rows).toEqual([])
    const [event] = await until(
      () => sql<{ error: string | null }>(
        `select error from public.push_events where recipient = $1 and kind = 'message' and sent_at is null
          order by created_at desc limit 1`,
        [mona.id],
      ),
      (r) => r[0]?.error != null,
    )
    expect(event?.error).toBe('subscriptions_gone')
  }, 60_000)
})

describe.skipIf(!ready)('a group\'s push, in both shapes of the call', () => {
  let ida: Member
  let mona: Member
  let nora: Member
  let group: string
  let device: FakeSubscription

  beforeAll(async () => {
    ida = await signUpMember('Ida Gruppe')
    mona = await signUpMember('Mona Gruppe')
    nora = await signUpMember('Nora Gruppe')
    await Promise.all([ida, mona, nora].map((m) => completeMember(m)))
    await connectMembers(ida, mona)
    await connectMembers(ida, nora)
    device = await deviceOf(mona)
    answer = 201
    // The trigger posts {event_ids}: one call for the statement that made the group (mona and nora are added).
    group = await makeGroup(ida, [mona, nora], 'Krimi-Runde')
  }, 120_000)

  it('being added arrives with the group\'s name, from the statement trigger ({event_ids})', async () => {
    const push = await nextPush()
    expect(JSON.parse(decryptPush(push.body, device).plaintext)).toEqual({
      kind: 'group_added',
      title: 'Neue Gruppe',
      body: 'Ida hat dich zur Gruppe „Krimi-Runde“ hinzugefügt.',
      url: `/friends/${group}`,
      tag: `chat:${group}`,
    })
  }, 60_000)

  it('a message in the group: the group\'s name as the title, the sender and the kind, never the text', async () => {
    const sent = await createChat(ida.client).send(group, 'Streng geheimer Text über Effi Briest', randomUUID())
    expect(sent.error).toBeNull()
    const push = await nextPush()
    expect(push.headers['urgency']).toBe('high')
    const { plaintext } = decryptPush(push.body, device)
    expect(JSON.parse(plaintext)).toEqual({
      kind: 'group_message',
      title: 'Krimi-Runde',
      body: 'Ida hat geschrieben.',
      url: `/friends/${group}`,
      tag: `chat:${group}`,
    })
    expect(plaintext).not.toContain('Effi')
  }, 60_000)

  it('a muted group sends nothing; one call still carries one event per recipient', async () => {
    const muted = await mona.client.rpc('set_group_mute', { p_conversation: group, p_until: 'infinity' })
    expect(muted.error).toBeNull()
    const before = await sql<{ n: number }>(`select count(*)::int as n from public.push_events where recipient = $1 and kind = 'group_message'`, [mona.id])
    const sent = await createChat(ida.client).send(group, 'Mona hört das nicht', randomUUID())
    expect(sent.error).toBeNull()
    await new Promise((r) => setTimeout(r, 1500))
    const after = await sql<{ n: number }>(`select count(*)::int as n from public.push_events where recipient = $1 and kind = 'group_message'`, [mona.id])
    expect(after[0]!.n).toBe(before[0]!.n)
    expect(captured).toHaveLength(0)
    await mona.client.rpc('set_group_mute', { p_conversation: group, p_until: null })
  }, 60_000)

  it('the function still takes the single shape {event_id}', async () => {
    const id = randomUUID()
    // Written without the dispatch trigger, so the only call is this test's.
    await sql(
      `do $$ begin
         set local session_replication_role = replica;
         insert into public.push_events (id, recipient, kind, actor, conversation_id)
         values ('${id}', '${mona.id}', 'group_message', '${ida.id}', '${group}');
       end $$`,
    )
    answer = 201
    const res = await fetch(`${stack.url}/functions/v1/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-secret': WEBHOOK_SECRET },
      body: JSON.stringify({ event_id: id }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ status: 'sent', sent: 1 })
    const push = await nextPush()
    expect(JSON.parse(decryptPush(push.body, device).plaintext)).toMatchObject({ kind: 'group_message', title: 'Krimi-Runde' })

    // And the list: both of a statement's events in one call, answered one by one.
    const [a, b] = [randomUUID(), randomUUID()]
    await sql(
      `do $$ begin
         set local session_replication_role = replica;
         insert into public.push_events (id, recipient, kind, actor, conversation_id)
         values ('${a}', '${mona.id}', 'group_message', '${ida.id}', '${group}'),
                ('${b}', '${mona.id}', 'group_message', '${ida.id}', '${group}');
       end $$`,
    )
    const batch = await fetch(`${stack.url}/functions/v1/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-secret': WEBHOOK_SECRET },
      body: JSON.stringify({ event_ids: [a, b] }),
    })
    expect(batch.status).toBe(200)
    const answered = (await batch.json()) as { status: string; results: { event_id: string; status: string }[] }
    expect(answered.status).toBe('batch')
    expect(answered.results.map((r) => [r.event_id, r.status]).sort()).toEqual([[a, 'sent'], [b, 'sent']].sort())
    await nextPush()
    await nextPush()

    const bad = await fetch(`${stack.url}/functions/v1/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-secret': WEBHOOK_SECRET },
      body: JSON.stringify({ event_ids: [] }),
    })
    expect(bad.status).toBe(400)
  }, 60_000)
})
