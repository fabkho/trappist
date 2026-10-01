import { beforeAll, describe, expect, it } from 'vitest'
import { signUpMember, type Member } from './support/member'
import { newClient } from './support/stack'

/**
 * What one member may learn about another, asked through the client the app
 * ships. The map needs names; nothing else about an account is anyone else's
 * business.
 */
describe('one member looking at another', () => {
  let ida: Member
  let berit: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
  })

  it('sees her name, because the map is made of names', async () => {
    const { data, error } = await ida.client
      .from('profiles')
      .select('id, name')
      .eq('id', berit.id)
      .single()

    expect(error).toBeNull()
    expect(data).toEqual({ id: berit.id, name: 'Berit Beispiel' })
  })

  it('sees only the columns a member is meant to see, and no way to her address', async () => {
    const { data } = await ida.client.from('profiles').select('*').eq('id', berit.id).single()

    // An allow-list rather than a list of forbidden names: a column added to
    // profiles has to be considered here before it can reach other members.
    // `invite_code_id` is the one entry that is not public by nature — it stays
    // readable only until the profile grows a private half (phone, spec 4.2) and
    // members are moved onto a view.
    expect(Object.keys(data ?? {}).sort()).toEqual([
      'completed_at',
      'created_at',
      'id',
      'invite_code_id',
      'name',
      'role',
      'terms_accepted_at',
      'updated_at',
    ])

    // The address is the account (spec 4.1 U4) and lives in auth, out of reach.
    expect(JSON.stringify(data)).not.toContain(berit.email)
    const { error } = await ida.client.from('profiles').select('id, email').eq('id', berit.id)
    expect(error).not.toBeNull()
  })

  it('cannot reach the invite codes at all', async () => {
    const { error } = await ida.client.from('invite_codes').select('code')

    // Not "no rows" but "no table": the grant is revoked, so a future policy
    // mistake cannot expose the codes either.
    expect(error?.code).toBe('42501')
  })

  it('cannot write to another member’s profile', async () => {
    const { data, error } = await ida.client
      .from('profiles')
      .update({ name: 'Umbenannt' })
      .eq('id', berit.id)
      .select()

    expect(error).toBeNull()
    expect(data).toEqual([])

    const { data: berits } = await berit.client
      .from('profiles')
      .select('name')
      .eq('id', berit.id)
      .single()
    expect(berits?.name).toBe('Berit Beispiel')
  })

  it('is nobody at all before signing in', async () => {
    const { data } = await newClient().from('profiles').select('id').limit(1)

    // Refused on the grant on one stack, filtered to nothing by the policy on
    // another: whether `profiles` is reachable by `anon` at all depends on the
    // exposure default the database was created under. What has to hold either
    // way is that a signed-out client comes back holding no member.
    expect(data ?? []).toEqual([])
  })
})
