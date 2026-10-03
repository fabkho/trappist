import { setup, teardown } from '../../tests/support/global-setup'

/**
 * The flows create complete members, invite codes and weekends on the shared local stack, under the
 * run's `TEST_DOMAIN`, exactly like the Vitest suite. Vitest swept them; the flows never did, and a
 * few dozen runs left more than a thousand complete members behind, enough to push `map_members` and
 * the weekend list over PostgREST's 1000-row cap and break the map for everyone. Playwright now
 * sweeps the same way: before the run (its own domain, and anything of any domain older than
 * `STALE_AFTER`) and after it.
 */
export default async function globalSetup() {
  await setup()
  return async () => {
    await teardown()
  }
}
