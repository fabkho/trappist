import { sql, stack, TEST_DOMAIN, TEST_INVITE_LABEL, TEST_WEEKEND_PREFIX } from './stack'

/**
 * The developer's local database holds accounts from manual testing, and a run
 * that failed halfway holds its own. Sweeping before and after keeps a run from
 * inheriting either — combined with a unique address per test, nothing a test
 * asserts depends on what was there first.
 */
async function sweep() {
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
           (select id::text from auth.users where email like '%@${TEST_DOMAIN}');
    commit;
  `)
  // Profiles, books and weekend links cascade from auth.users; invite codes and
  // weekends are marked by their fixtures.
  await sql('delete from auth.users where email like $1', [`%@${TEST_DOMAIN}`])
  await sql('delete from public.invite_codes where label = $1', [TEST_INVITE_LABEL])
  await sql('delete from public.weekends where title like $1', [`${TEST_WEEKEND_PREFIX} %`])
}

export async function setup() {
  const health = await fetch(`${stack.url}/rest/v1/`, {
    headers: { apikey: stack.anonKey },
  }).catch(() => null)
  if (!health?.ok) {
    throw new Error(
      `No Supabase stack answering at ${stack.url}. Run \`supabase start\` in the repo root.`,
    )
  }
  await sweep()
}

export async function teardown() {
  await sweep()
}
