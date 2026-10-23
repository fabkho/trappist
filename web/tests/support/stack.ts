import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Client as PgClient } from 'pg'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
// Relative rather than through the `@` alias: the Playwright suite imports these
// helpers too, and it resolves modules without Vitest's alias config.
import { createSupabaseClient, type SessionStorage } from '../../app/data/createSupabaseClient'

/**
 * Reads one value from `supabase status -o env`, run in the repo root. The anon
 * key differs per machine and never belongs in the repo, so it is asked for
 * rather than hardcoded.
 */
function localStackValue(name: string): string {
  const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))
  const env = execFileSync('supabase', ['status', '-o', 'env'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const match = env.match(new RegExp(`^${name}="?([^"\\n]+)"?$`, 'm'))
  if (!match) throw new Error(`\`supabase status\` did not report ${name}. Is the stack running?`)
  return match[1]
}

let cachedServiceRoleKey: string | undefined

/**
 * The service role key, for what only the server may do: the covers backfill, and
 * the member fixture's sign-in code (`adminClient`). Never the app's. Asked of
 * `supabase status` once per test file at most.
 */
export function serviceRoleKey(): string {
  cachedServiceRoleKey ??=
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? localStackValue('SERVICE_ROLE_KEY')
  return cachedServiceRoleKey
}

let cachedAdmin: SupabaseClient | undefined

/** A client with the service role key and no session of its own, for the admin API. */
export function adminClient(): SupabaseClient {
  cachedAdmin ??= createClient(stack.url, serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return cachedAdmin
}

/**
 * Coordinates for the local stack. The defaults are what `supabase start`
 * hands out; CI overrides them from `supabase status -o env`.
 */
export const stack = {
  url: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
  anonKey: process.env.SUPABASE_ANON_KEY ?? localStackValue('ANON_KEY'),
  dbUrl: process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  mailUrl: process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324',
}

/**
 * Says so, in one sentence, when the stack is not up: every fixture, every
 * client and the e2e run lock (`web/e2e/support/run-lock.ts`) needs it, and
 * "No Supabase stack answering" is more use than the `fetch failed` or
 * `ECONNREFUSED` underneath.
 */
export async function assertStackRunning(): Promise<void> {
  const health = await fetch(`${stack.url}/rest/v1/`, {
    headers: { apikey: stack.anonKey },
  }).catch(() => null)
  if (!health?.ok) {
    throw new Error(
      `No Supabase stack answering at ${stack.url}. Run \`supabase start\` in the repo root.`,
    )
  }
}

/**
 * Lifts the local Realtime server's event rate limit, once per run.
 *
 * Why: the tenant of a self-hosted stack carries Realtime's own default, 100 events a second
 * (`TENANT_MAX_EVENTS_PER_SECOND`), and that is far below what this suite produces — one feed post
 * fans out to every member, and a full run bursts through ~2000 events a second. Realtime counts them
 * in five-second buckets over the last twelve (`Realtime.RateCounter`: `avg = sum / buckets / 5`), and
 * while the average sits above the limit the replication connection drops every broadcast a trigger
 * writes and logs `UnableToBroadcastChanges: :too_many_requests`
 * (`Realtime.Tenants.ReplicationConnection.check_rate_limit`). The event is then simply gone: the test
 * that waits for it (`realtime.test.ts`, `chat-store-groups.test.ts`, and every store that learns of a
 * message only from its channel) times out although nothing is wrong with the app, and so does the e2e
 * flow that watches a message or a group arrive live (`e2e/chat.spec.ts`).
 *
 * It is the local stack's limit, not the product's: production's tenant belongs to the project's plan,
 * and a member's own client never produces this load. So the limit is raised for the stack (100_000, a
 * thousandfold the default and still bounded) through Realtime's own admin API, the one path that
 * restarts the tenant's rate counter — a plain `update _realtime.tenants` is not even allowed for
 * `postgres`, and it would not take effect. The call is idempotent and survives the run; a stack that
 * is recreated (`supabase stop --no-backup`, `db reset`, or a restart of the realtime container, whose
 * seed recreates the tenant) starts at the default again, and the next run raises it again.
 */
export async function raiseRealtimeEventLimit(limit = 100_000): Promise<void> {
  // The admin API is behind the same Kong (`/realtime/v1/api`), and it takes a token signed with the
  // stack's JWT secret: the service role key already is one. The stack has one tenant (`realtime-dev`),
  // and its external id is asked for rather than assumed.
  const headers = { authorization: `Bearer ${serviceRoleKey()}`, 'content-type': 'application/json' }
  const tenants = await fetch(`${stack.url}/realtime/v1/api/tenants`, { headers }).catch(() => null)
  if (!tenants?.ok) {
    throw new Error(
      `Realtime's admin API did not answer at ${stack.url}/realtime/v1/api/tenants (${tenants?.status ?? 'no response'}). ` +
        'The suite needs it to lift the local tenant\'s event rate limit (tests/support/stack.ts).',
    )
  }
  for (const tenant of (await tenants.json()).data as { external_id: string; max_events_per_second: number }[]) {
    if (tenant.max_events_per_second >= limit) continue
    const patched = await fetch(`${stack.url}/realtime/v1/api/tenants/${tenant.external_id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ tenant: { max_events_per_second: limit } }),
    })
    if (!patched.ok) {
      throw new Error(
        `Raising tenant ${tenant.external_id}'s max_events_per_second to ${limit} failed: ${patched.status} ${await patched.text()}`,
      )
    }
  }
}

/**
 * Every address a run invents ends here, which is what makes a run independent
 * of whatever the developer's database already holds — nothing is counted, and
 * the teardown removes exactly this domain.
 */
// TEST_DOMAIN overrides it, so two checkouts can run their suites against the
// shared local stack at once without one teardown sweeping the other's members.
export const TEST_DOMAIN = process.env.TEST_DOMAIN || checkoutDomain()

/**
 * The domain of a run that named none (`c-3f9a1c.test`): the checkout's own,
 * from a short hash of its absolute path. The one old default
 * (`trappist.test`) was every checkout's, so two of them on the shared stack
 * swept each other's fixture users and invite codes mid-run — a fixture signup
 * that suddenly finds its own code used up (issue #107). A checkout's path does
 * not change, so its runs keep one domain, and its stale fixtures stay its own
 * to sweep (by age, like any other run's).
 */
function checkoutDomain(): string {
  const root = fileURLToPath(new URL('../../..', import.meta.url))
  return `c-${createHash('sha1').update(root).digest('hex').slice(0, 6)}.test`
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`
}

// ------------------------------------------------------------------ database

/**
 * Fixtures and assertions that no client is allowed to make: invite codes are
 * unreachable through the API by design (the grant is revoked, see the M0
 * migration), so the organizer's side of the world is set up over SQL.
 */
export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const db = new PgClient({ connectionString: stack.dbUrl })
  await db.connect()
  try {
    const result = await db.query(text, params)
    return result.rows as T[]
  } finally {
    await db.end()
  }
}

type InviteFixture = {
  maxUses?: number
  uses?: number
  expiresAt?: Date | null
  /** The weekend the code belongs to (signing up with it or redeeming it links her); none by default. */
  weekendId?: string | null
}

/** A fresh code per test, so nothing depends on the seed's stock being unused. */
export async function createInviteCode({
  maxUses = 1,
  uses = 0,
  expiresAt = null,
  weekendId = null,
}: InviteFixture = {}): Promise<string> {
  const code = `VITEST${randomUUID().slice(0, 8).toUpperCase()}`
  await sql(
    `insert into public.invite_codes (code, label, max_uses, uses, expires_at, weekend_id)
     values ($1, $5, $2, $3, $4, $6)`,
    [code, maxUses, uses, expiresAt, TEST_INVITE_LABEL, weekendId],
  )
  return code
}

/** What the global setup sweeps up: every weekend a run creates carries this in its location (a title is derived: „Volume N“). */
export const TEST_WEEKEND_PREFIX = `Vitest[${TEST_DOMAIN}]`

/**
 * What the global setup sweeps up: the profile options (genres, drinks, hobbies) a run adds start
 * with this. Short, since a label holds at most 40 characters: "Vitest" and a tag of the run's domain.
 */
export const TEST_OPTION_PREFIX = `Vitest ${createHash('sha1').update(TEST_DOMAIN).digest('hex').slice(0, 6)}`

/** What the global setup sweeps up: the invite codes a run creates carry this label. */
export const TEST_INVITE_LABEL = `vitest ${TEST_DOMAIN}`

/**
 * A retreat weekend of the test's own, so the wizard's weekend step never
 * depends on the seed's catalogue. Weekends are the organizer's, so this is SQL.
 */
export async function createWeekend({ active = true }: { active?: boolean } = {}): Promise<string> {
  const rows = await sql<{ id: string }>(
    `insert into public.weekends (title, starts_on, ends_on, location, is_active)
     values ('', '2026-05-01', '2026-05-03', $1, $2) returning id`,
    [`${TEST_WEEKEND_PREFIX} Eifel ${randomUUID().slice(0, 8)}`, active],
  )
  return rows[0].id
}

export async function inviteCodeUses(code: string): Promise<number> {
  const rows = await sql<{ uses: number }>(
    'select uses from public.invite_codes where code = $1::citext',
    [code],
  )
  return rows[0]?.uses ?? -1
}

export async function accountExists(email: string): Promise<boolean> {
  const rows = await sql('select 1 from auth.users where email = $1', [email])
  return rows.length > 0
}

/**
 * Asked over SQL rather than through a client, because the point of the
 * question is usually that there is nobody signed in to ask it as.
 */
export async function profileExists(email: string): Promise<boolean> {
  const rows = await sql(
    'select 1 from public.profiles p join auth.users u on u.id = p.id where u.email = $1',
    [email],
  )
  return rows.length > 0
}

// ---------------------------------------------------------------- mailbox

type MailpitMessage = { ID: string; Created: string }

async function mailboxFor(email: string): Promise<MailpitMessage[]> {
  const query = encodeURIComponent(`to:${email}`)
  const response = await fetch(`${stack.mailUrl}/api/v1/search?query=${query}`)
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`)
  const body = (await response.json()) as { messages: MailpitMessage[] }
  return body.messages ?? []
}

export async function mailCount(email: string): Promise<number> {
  return (await mailboxFor(email)).length
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * GoTrue refuses a second mail to the same address inside
 * `auth.email.max_frequency` (1s locally, supabase/config.toml). Tests that ask
 * for another code for an address wait it out: 1.5 s after the last mail
 * Mailpit received for it, so nothing when there was none (a fixture member
 * gets no mail) or it is old enough. Only for an address whose last mail, if
 * any, has arrived: a request still on its way is not in the mailbox yet.
 */
export async function emailCooldown(email?: string): Promise<void> {
  // Without an address (or right after a request whose mail may still be on its
  // way), the whole 1.5 s.
  if (!email) return sleep(1_500)
  const [latest] = await mailboxFor(email)
  if (!latest) return
  const wait = 1_500 - (Date.now() - Date.parse(latest.Created))
  if (wait > 0) await sleep(wait)
}

/**
 * Reads the six-digit code out of the mail the way a member reads it out of her
 * inbox. Delivery is asynchronous, hence the poll.
 */
export async function readMailedCode(email: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const [latest] = await mailboxFor(email)
    if (latest) {
      const response = await fetch(`${stack.mailUrl}/api/v1/message/${latest.ID}`)
      const body = (await response.json()) as { Text: string }
      const match = body.Text.match(/\b(\d{6})\b/)
      if (match) return match[1]
      throw new Error(`No six-digit code in the mail to ${email}: ${body.Text}`)
    }
    await sleep(200)
  }
  throw new Error(`No mail arrived for ${email} within ${timeoutMs}ms`)
}

/** Anything but the code that was sent, for the mistyped-code case. */
export function mistype(code: string): string {
  return code
    .split('')
    .map((digit) => String((Number(digit) + 1) % 10))
    .join('')
}

// ----------------------------------------------------------------- clients

/** A throwaway keychain: one per client, so two members can be signed in at once. */
export function memoryStorage(): SessionStorage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
  }
}

/** The app's client, configured exactly as the app configures it. */
export function newClient(storage: SessionStorage = memoryStorage()): SupabaseClient {
  return createSupabaseClient(stack.url, stack.anonKey, storage)
}

// -------------------------------------------------------------------- the host

/**
 * The tag the host lock is derived from, hashed the way the migrations take
 * their locks. One key for the whole stack: the point is that the files wait for
 * each other (issue #99).
 */
const HOST_TAG = 'test:the_one_host'

/** How long a test waits for another's window over one row before it gives up and says so, in ms. */
const LOCK_WAIT_MS = 20_000

/**
 * Waits for `tag`. `pg_try_advisory_lock` in a loop rather than a blocking
 * `pg_advisory_lock`, so a test that waits too long names the reason instead of
 * dying in Vitest's hook timeout as if the stack were down.
 */
async function takeLock(db: PgClient, tag: string, tooLate: string): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_MS
  for (;;) {
    const { rows } = await db.query<{ taken: boolean }>(
      'select pg_try_advisory_lock(hashtextextended($1, 0)) as taken',
      [tag],
    )
    if (rows[0]!.taken) return
    if (Date.now() > deadline) throw new Error(tooLate)
    await sleep(250)
  }
}

/**
 * `tag` held for the length of `body`, on a connection of its own: the files wait
 * for each other, and the lock dies with the connection, so a crashed test cannot
 * wedge the ones after it.
 */
async function withLock<T>(tag: string, tooLate: string, body: (db: PgClient) => Promise<T>): Promise<T> {
  const db = new PgClient({ connectionString: stack.dbUrl })
  await db.connect()
  try {
    await takeLock(db, tag, tooLate)
    return await body(db)
  } finally {
    await db.query('select pg_advisory_unlock(hashtextextended($1, 0))', [tag])
    await db.end()
  }
}

/** Who is the host right now: the seeded `nina@trappist.local` on a healthy stack. */
export async function hostId(): Promise<string | null> {
  const rows = await sql<{ id: string }>('select id from public.accounts where is_host')
  return rows[0]?.id ?? null
}

/**
 * The handover in one transaction: between the two updates the stack would have
 * no host, and a test that died in between would leave it that way.
 */
async function moveHost(db: PgClient, id: string | null): Promise<void> {
  await db.query('begin')
  try {
    await db.query('update public.accounts set is_host = false where is_host')
    if (id) await db.query('update public.accounts set is_host = true where id = $1', [id])
    await db.query('commit')
  } catch (error) {
    await db.query('rollback')
    throw error
  }
}

/**
 * The host (Gastgeberin) for the length of `body` — and the previous host back
 * afterwards, whatever the test does.
 *
 * `accounts.is_host` holds at most one account (the partial unique index
 * `accounts_one_host`), so a window that moves her has to be exclusive and has
 * to end where it started. `profile.test.ts` and `admin.test.ts` each make a
 * member of their own the host, and Vitest runs the files in parallel against
 * the one local stack: side by side the second one hit `23505` on the index
 * (issue #99), and a run that died between "the previous host steps aside" and
 * "the new one is in" left the stack with no host at all. So the snapshot, the
 * handover, the body and the way back all sit behind `pg_advisory_lock` on a
 * connection of its own: the files wait for each other, and the previous host
 * comes back in a `finally`. The lock dies with the connection, so a crashed
 * test cannot wedge the ones after it.
 */
export async function withHost<T>(id: string, body: () => Promise<T>): Promise<T> {
  return withLock(
    HOST_TAG,
    `Waited ${LOCK_WAIT_MS / 1000} s for the host: another test that moves her is still running (issue #99).`,
    async (db) => {
      const previous = (await db.query<{ id: string }>('select id from public.accounts where is_host')).rows[0]?.id ?? null
      try {
        await moveHost(db, id)
        return await body()
      } finally {
        await moveHost(db, previous)
      }
    },
  )
}

// ---------------------------------------------------------------- the pin

/**
 * The tag of the pin lock. `feed_posts_one_pin` (the partial unique index on
 * `pinned_at`) is one row for the whole stack, and `feed_pinned()` hands out
 * whoever pinned last: "this is the announcement" is only true while no other
 * file pins. `feed.test.ts` and `feed-store.test.ts` both pin, and Vitest runs
 * the files side by side — the same story as the one host above (issue #99), and
 * bit the same way (CI run 38706419901: `feed.test.ts` read `Berit Store`'s
 * „Anpinnen bitte“ where it expected no announcement, because `feed-store.test.ts`
 * had pinned it in the meantime).
 */
const PIN_TAG = 'test:the_one_pin'

/**
 * The one pinned announcement, for the length of `body`: the files that pin wait
 * for each other, so what `feed_pinned()` answers means what the assertion says.
 * The pin itself is a member-visible rule (`supabase/tests/feed_test.sql`), so the
 * windows only touch the client side. See `PIN_TAG`.
 */
export function withPin<T>(body: () => Promise<T>): Promise<T> {
  return withLock(
    PIN_TAG,
    `Waited ${LOCK_WAIT_MS / 1000} s for the pinned announcement: another test that pins is still running.`,
    async () => body(),
  )
}
