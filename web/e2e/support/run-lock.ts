import { Client as PgClient } from 'pg'
// Relative rather than through the `@` alias: the Playwright setup resolves
// modules without Vitest's alias config, like the helpers next to it.
import { sleep, stack } from '../../tests/support/stack'

/**
 * One e2e run at a time on the shared local stack.
 *
 * `TEST_DOMAIN` keeps two runs' *fixtures* apart, never what the seed owns: the
 * map, sheet and host flows sign in the seeded dev account
 * (`dev@trappist.local`), a flow that answers Johanna's request puts the seed
 * back, `accounts.is_host` holds exactly one account (Nina, until `host.spec`
 * makes a member of its own the host), sign-ups share GoTrue's rate limit and
 * the dev account's connect requests share the 20-per-24-h counter. Two runs
 * side by side therefore break each other — all of it seen on 2026-10-08 — so a
 * run holds a Postgres advisory lock for its whole length and the runs behind
 * it wait, instead of tiptoeing around each other with more and more `dependencies`.
 *
 * The lock is a *session* lock on a connection of its own that stays open from
 * global setup to global teardown (`global-sweep.ts`). It dies with the
 * connection, so a run that is killed, crashes or is Ctrl-C'd never blocks the
 * runs after it, and `withHost` (`tests/support/stack.ts`, issue #99) takes its
 * own key the same way. Playwright starts this run's `nuxt dev` (its own port,
 * `E2E_PORT`) before global setup runs, so waiting costs no compile time.
 *
 * The Vitest suite does not take it: it is the suite that made the stack
 * parallel-safe (its files make their own members and codes under a test
 * domain, its one shared account moves behind `withHost`), and a `pnpm test`
 * that had to wait up to 15 min for whoever is running flows would be worse
 * than the collisions that remain.
 */

/** The tag the lock is derived from, hashed the way the migrations and `withHost` take theirs. */
const RUN_TAG = 'test:e2e_run'

/** How long a run waits for a free stack before it gives up and says so, in ms. */
const WAIT_MS = 15 * 60_000

/** How often the waiting time is reported, in ms. */
const REPORT_EVERY_MS = 30_000

/** How often the lock is asked for, in ms: short enough to start the moment the run before it ends. */
const POLL_MS = 1_000

/** Printed once when the wait starts, and with the waiting time every 30 s while it lasts. */
const WAITING = 'Warte auf einen anderen e2e-Lauf auf dem geteilten Stack …'

/**
 * `E2E_NO_LOCK=1` for a checkout that has the stack to itself — a lone
 * developer, or CI, where nothing else is running against it.
 */
function skipped(): boolean {
  return /^(1|true|yes)$/i.test(process.env.E2E_NO_LOCK ?? '')
}

/** What a successful `acquireRunLock` hands back: the way out of the lock. */
export type RunLock = {
  /** Unlocks and closes the connection the lock lives on. Safe to call once, at teardown. */
  release: () => Promise<void>
}

/**
 * Takes the run lock, waiting for it if another run holds it.
 *
 * A blocking `pg_advisory_lock` would sit inside one query and could neither
 * report the wait nor give up on it, so this asks with `pg_try_advisory_lock`
 * in a loop — the shape `withHost` uses — and names the reason on the way out.
 */
export async function acquireRunLock(): Promise<RunLock> {
  if (skipped()) {
    console.log('E2E_NO_LOCK gesetzt: keine Sperre auf dem geteilten Stack.')
    return { release: async () => {} }
  }

  const db = new PgClient({ connectionString: stack.dbUrl })
  await db.connect()
  // The lock dies with the connection anyway; this ends it a moment earlier
  // when the run is killed between global setup and global teardown, so the
  // next run starts without waiting for this process to go.
  const onExit = () => void db.end()
  process.once('exit', onExit)

  const startedAt = Date.now()
  let reportedAt: number | null = null
  for (;;) {
    const { rows } = await db.query<{ taken: boolean }>(
      'select pg_try_advisory_lock(hashtextextended($1, 0)) as taken',
      [RUN_TAG],
    )
    if (rows[0]!.taken) {
      if (reportedAt !== null) {
        const waited = Math.round((Date.now() - startedAt) / 1000)
        console.log(`Frei: der geteilte Stack gehört diesem Lauf (nach ${waited} s Warten).`)
      }
      break
    }

    const waited = Date.now() - startedAt
    if (waited >= WAIT_MS) {
      await db.end()
      throw new Error(
        `Waited ${Math.round(WAIT_MS / 60_000)} min for the shared stack: another e2e run still holds its run lock. ` +
          `Stop that run, or start this one with E2E_NO_LOCK=1 if nothing else uses the stack.`,
      )
    }
    // Once when the wait starts, then the waiting time every 30 s while it lasts.
    if (reportedAt === null || waited - reportedAt >= REPORT_EVERY_MS) {
      console.log(reportedAt === null ? WAITING : `${WAITING} (${Math.round(waited / 1000)} s)`)
      reportedAt = waited
    }
    await sleep(POLL_MS)
  }

  return {
    release: async () => {
      process.off('exit', onExit)
      try {
        await db.query('select pg_advisory_unlock(hashtextextended($1, 0))', [RUN_TAG])
      } finally {
        await db.end()
      }
    },
  }
}
