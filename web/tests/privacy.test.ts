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
    // What an account may do, and how it got in, is not here at all — that
    // lives on `accounts`, which only its owner and the admins can read.
    expect(Object.keys(data ?? {}).sort()).toEqual([
      'completed_at',
      'created_at',
      'id',
      'name',
      'updated_at',
    ])

    // The address is the account (spec 4.1 U4) and lives in auth, out of reach.
    expect(JSON.stringify(data)).not.toContain(berit.email)
    const { error } = await ida.client.from('profiles').select('id, email').eq('id', berit.id)
    expect(error).not.toBeNull()
  })

  it('cannot see what another member’s account is allowed to do', async () => {
    const { data } = await ida.client.from('accounts').select('*').eq('id', berit.id)
    expect(data ?? []).toEqual([])

    // Her own is hers to read, so this is a policy narrowing the table and not
    // the table being unreachable.
    const { data: own } = await ida.client.from('accounts').select('role').eq('id', ida.id).single()
    expect(own).toEqual({ role: 'member' })
  })

  it('cannot rewrite what her own account was let in on', async () => {
    // The update grant names `role` alone, so these are refused on privilege
    // rather than filtered away by a policy.
    const invite = await ida.client
      .from('accounts')
      .update({ invite_code_id: null })
      .eq('id', ida.id)
    expect(invite.error?.code).toBe('42501')

    const terms = await ida.client
      .from('accounts')
      .update({ terms_accepted_at: new Date().toISOString() })
      .eq('id', ida.id)
    expect(terms.error?.code).toBe('42501')

    // The role she may name, but no policy lets her update any row.
    const { data: promoted } = await ida.client
      .from('accounts')
      .update({ role: 'admin' })
      .eq('id', ida.id)
      .select()
    expect(promoted).toEqual([])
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
