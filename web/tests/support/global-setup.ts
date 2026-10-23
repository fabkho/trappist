import {
  assertStackRunning,
  raiseRealtimeEventLimit,
  sql,
  TEST_DOMAIN,
  TEST_INVITE_LABEL,
  TEST_OPTION_PREFIX,
  TEST_WEEKEND_PREFIX,
} from './stack'

/**
 * How old another run's fixtures must be before this run sweeps them too. A
 * run takes minutes; a crashed or abandoned one (any checkout, any
 * TEST_DOMAIN) would otherwise leave its members, codes and weekends on the
 * shared stack for good, and enough leftover weekends push the real ones past
 * PostgREST's 1000-row limit (the map's filter chips lose them). A parallel
 * run younger than this is never touched.
 */
export const STALE_AFTER = '6 hours'

/**
 * The developer's local database holds accounts from manual testing, and a run
 * that failed halfway holds its own. Sweeping before and after keeps a run from
 * inheriting either — combined with a unique address per test, nothing a test
 * asserts depends on what was there first. This run's own fixtures go
 * whatever their age; any test domain's (`*.test`, `vitest …`, `Vitest[…]`)
 * once they are older than STALE_AFTER.
 */
async function sweep() {
  const users = `
    select id from auth.users
     where email like $1
        or (email like '%.test' and created_at < now() - interval '${STALE_AFTER}')`
  const params = [`%@${TEST_DOMAIN}`]

  // Photos are removed through the API by the tests that upload them; a run
  // that died in between leaves the row behind, which only SQL can reach (the
  // storage schema refuses direct deletes unless asked to). Before the users,
  // whose ids name the folders.
  await sql(`
    begin;
    set local storage.allow_delete_query = 'true';
    delete from storage.objects
     where bucket_id = 'avatars'
       and (storage.foldername(name))[1] in
           (select id::text from auth.users
             where email like '%@${TEST_DOMAIN}'
                or (email like '%.test' and created_at < now() - interval '${STALE_AFTER}'));
    commit;
  `)
  // The Protokoll lines of the swept admins, and the addresses bans blocked
  // (they outlive the accounts on purpose).
  await sql(`delete from public.admin_log where actor_id in (${users})`, params)
  await sql(
    `delete from public.banned_emails
      where email like $1
         or (email like '%.test' and banned_at < now() - interval '${STALE_AFTER}')`,
    params,
  )
  // A report of a group message points at its group; deleting the swept members in one statement would set that
  // pointer null on a row whose reporter has just gone, which the foreign key refuses. They go first.
  await sql(`delete from public.reports where reporter_id in (${users}) or reported_id in (${users})`, params)
  // Profiles, books and weekend links cascade from auth.users; invite codes and
  // weekends are marked by their fixtures.
  await sql(`delete from auth.users where id in (${users})`, params)
  await sql(
    `delete from public.invite_codes
      where label = $1
         or (label like 'vitest %' and created_at < now() - interval '${STALE_AFTER}')`,
    [TEST_INVITE_LABEL],
  )
  // The genres, drinks and hobbies a run added (and retired): the Orga never deletes one, the
  // sweep does, with the Protokoll lines about them. Their keys on swept profiles went above.
  const options = `
    select id from public.profile_options
     where label like $1
        or (label like 'Vitest %' and created_at < now() - interval '${STALE_AFTER}')`
  await sql(`delete from public.admin_log where target_id in (${options})`, [`${TEST_OPTION_PREFIX}%`])
  await sql(`delete from public.profile_options where id in (${options})`, [`${TEST_OPTION_PREFIX}%`])
  await sql(
    `delete from public.weekends
      where location like $1
         or (location like 'Vitest[%' and created_at < now() - interval '${STALE_AFTER}')`,
    [`${TEST_WEEKEND_PREFIX} %`],
  )
}

export async function setup() {
  await assertStackRunning()
  // Once per run, before any file: the local Realtime server drops broadcasts while the run is
  // above its tenant's 100 events a second, and the tests and flows that wait for one then time out
  // (`raiseRealtimeEventLimit` in stack.ts says why, and what production has instead). The e2e and
  // guide runs come through this same `setup()` (`e2e/support/global-sweep.ts`, the guide config),
  // so the flows that wait on a live event get it too.
  await raiseRealtimeEventLimit()
  await sweep()
}

export async function teardown() {
  await sweep()
}
