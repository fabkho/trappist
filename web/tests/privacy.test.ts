import { beforeAll, describe, expect, it } from 'vitest'
import { completeMember, signUpMember, type Member } from './support/member'
import { newClient } from './support/stack'

/**
 * What one member may learn about another, asked through the client the app
 * ships. The map needs names; nothing else about an account is anyone else's
 * business. Both have finished the wizard: until then the profile gate shows a
 * member nobody (see the end of this file).
 */
describe('one member looking at another', () => {
  let ida: Member
  let berit: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    await completeMember(ida)
    await completeMember(berit)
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

  it('sees only the columns a member is meant to see, never a date of birth, and no way to her address', async () => {
    // An allow-list rather than a list of forbidden names: the select grant on
    // profiles names its columns, so a column added to the table has to be
    // granted here before it can reach other members, and `*` is refused.
    // What an account may do, and how it got in, is not here at all — that
    // lives on `accounts`, which only its owner and the admins can read.
    // The location is the jittered pin, never the centre that was picked.
    const visible = [
      'avatar_path',
      'bio',
      'city',
      'completed_at',
      'created_at',
      'genre_other',
      'genres',
      'id',
      'lat',
      'lng',
      'name',
      'updated_at',
      'wizard_step',
    ]
    const { data, error: allowed } = await ida.client
      .from('profiles')
      .select(visible.join(', '))
      .eq('id', berit.id)
      .single()
    expect(allowed).toBeNull()
    expect(Object.keys(data ?? {}).sort()).toEqual(visible)

    const { error: star } = await ida.client.from('profiles').select('*').eq('id', berit.id)
    expect(star?.message).toMatch(/permission denied/)

    // The date of birth: members see the age only (spec 9), hers included.
    const { error: other } = await ida.client.from('profiles').select('birth_date').eq('id', berit.id)
    expect(other?.message).toMatch(/permission denied/)
    const { error: own } = await ida.client.from('profiles').select('birth_date').eq('id', ida.id)
    expect(own?.message).toMatch(/permission denied/)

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
      .select('id, name')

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

/**
 * The profile gate (spec 4.1 U5, #5), from the client's side: the database, not
 * the navigation, keeps a half-finished profile off everybody's map and keeps a
 * member who has not finished from looking around.
 */
describe('the profile gate', () => {
  let done: Member
  let fresh: Member

  beforeAll(async () => {
    done = await signUpMember('Fertig Frieda')
    fresh = await signUpMember('Neu Nora')
    await completeMember(done)
  })

  it('hides a member who has not finished from everyone else', async () => {
    const { data, error } = await done.client.from('profiles').select('id').eq('id', fresh.id)
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('shows a member who has not finished nobody but herself', async () => {
    const { data: others } = await fresh.client.from('profiles').select('id').neq('id', fresh.id)
    expect(others).toEqual([])
    const { data: books } = await fresh.client.from('books').select('id').eq('profile_id', done.id)
    expect(books).toEqual([])
    const { data: own } = await fresh.client.from('profiles').select('id').eq('id', fresh.id)
    expect(own).toEqual([{ id: fresh.id }])
  })

  it('opens both ways the moment she finishes', async () => {
    await completeMember(fresh)
    const { data: seen } = await done.client.from('profiles').select('id').eq('id', fresh.id)
    expect(seen).toEqual([{ id: fresh.id }])
    const { data: sees } = await fresh.client.from('books').select('title').eq('profile_id', done.id)
    expect(sees).toEqual([{ title: 'Middlemarch' }, { title: 'Stoner' }, { title: 'Die Wand' }])
  })
})
