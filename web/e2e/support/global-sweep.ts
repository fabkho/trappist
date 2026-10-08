import { assertStackRunning, sql } from '../../tests/support/stack'
import { setup, teardown } from '../../tests/support/global-setup'
import { acquireRunLock } from './run-lock'

/**
 * The seed's ready-made member: the one the map and sheet flows sign in, and the
 * account whose connect requests the counter below is about.
 */
const DEV_EMAIL = 'dev@trappist.local'

/**
 * The flows create complete members, invite codes and weekends on the shared local stack, under the
 * run's `TEST_DOMAIN`, exactly like the Vitest suite. Vitest swept them; the flows never did, and a
 * few dozen runs left more than a thousand complete members behind, enough to push `map_members` and
 * the weekend list over PostgREST's 1000-row cap and break the map for everyone. Playwright now
 * sweeps the same way: before the run (its own domain, and anything of any domain older than
 * `STALE_AFTER`) and after it.
 *
 * Before any of it the run takes the stack's run lock (`run-lock.ts`), and it keeps it until the
 * sweep at the end: one run at a time, whatever its `TEST_DOMAIN`, because the seed's dev account,
 * the one host and the auth limits belong to the whole stack, not to a domain.
 */
export default async function globalSetup() {
  // Before the lock: a stack that is not running should say so rather than fail
  // inside the lock's own connection. (`setup` checks again, one request.)
  await assertStackRunning()
  const lock = await acquireRunLock()
  try {
    await setup()
    await clearDevRequestLog()
  } catch (error) {
    await lock.release()
    throw error
  }
  return async () => {
    try {
      await teardown()
    } finally {
      // However the sweep ends, the stack is free again.
      await lock.release()
    }
  }
}

/**
 * The connect requests the dev account has made. `connection_request` refuses
 * after 20 in 24 h, the log is database-only (no grant reaches it), and every
 * run that signs her in and asks for a connection spends some of it, so a run
 * would inherit the counter of the runs before it and fail on a limit no test
 * of its own touched. Inside the lock, so no other run's request lands in this
 * delete.
 */
async function clearDevRequestLog() {
  await sql(
    `delete from public.connection_request_log
      where requester_id = (select id from auth.users where email = $1)`,
    [DEV_EMAIL],
  )
}
