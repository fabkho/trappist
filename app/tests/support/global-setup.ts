import { sql, stack, TEST_DOMAIN } from './stack'

/**
 * The developer's local database holds accounts from manual testing, and a run
 * that failed halfway holds its own. Sweeping before and after keeps a run from
 * inheriting either — combined with a unique address per test, nothing a test
 * asserts depends on what was there first.
 */
async function sweep() {
  // Profiles cascade from auth.users; invite codes are labelled by the fixture.
  await sql('delete from auth.users where email like $1', [`%@${TEST_DOMAIN}`])
  await sql("delete from public.invite_codes where label = 'vitest'")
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
