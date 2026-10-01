import { describe, expect, it } from 'vitest'
import { createAuth } from '@/data/auth'
import {
  accountExists,
  createInviteCode,
  inviteCodeUses,
  mailCount,
  newClient,
  readMailedCode,
  uniqueEmail,
} from './support/stack'

/**
 * Signup, from the app's side of the wire. The database's own rules are proven
 * in supabase/tests (pgTAP); what is proven here is that the module the screens
 * call reaches those rules, consumes a code exactly once, and turns each
 * refusal into a sentence a member can read.
 */
describe('signup with an invite code', () => {
  it('lets a live code through and signs the new member in with the mailed code', async () => {
    const code = await createInviteCode({ maxUses: 2 })
    const email = uniqueEmail('signup')
    const client = newClient()
    const auth = createAuth(client)

    expect(await auth.requestSignUpCode({ email, name: 'Ida Testerin', inviteCode: code })).toEqual({
      error: null,
    })

    expect(await auth.verifyCode(email, await readMailedCode(email))).toEqual({ error: null })

    const { data } = await client.auth.getUser()
    expect(data.user?.email).toBe(email)

    // The trigger's side of the bargain, seen through the API the app uses: a
    // profile under the name given at signup, not yet complete.
    const { data: profile } = await client
      .from('profiles')
      .select('name, role, completed_at')
      .eq('id', data.user!.id)
      .single()
    expect(profile).toEqual({ name: 'Ida Testerin', role: 'member', completed_at: null })

    expect(await inviteCodeUses(code)).toBe(1)
  })

  it('refuses a code nobody handed out, without mailing or creating anything', async () => {
    const email = uniqueEmail('unknown-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({
      email,
      name: 'Mallory',
      inviteCode: 'NOSUCHCODE',
    })

    expect(error).toBe('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
  })

  it('refuses an expired code and leaves no account behind', async () => {
    const code = await createInviteCode({ expiresAt: new Date(Date.now() - 60_000) })
    const email = uniqueEmail('expired-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({ email, name: 'Mallory', inviteCode: code })

    // The pre-flight only ever learns whether a code is usable — deliberately,
    // so the endpoint cannot be used to probe the code table. Expired, used up
    // and invented all read the same to the person at the form.
    expect(error).toBe('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
  })

  it('refuses a code that has been used up, and does not raise its count', async () => {
    const code = await createInviteCode({ maxUses: 1, uses: 1 })
    const email = uniqueEmail('exhausted-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({ email, name: 'Mallory', inviteCode: code })

    expect(error).toBe('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    expect(await inviteCodeUses(code)).toBe(1)
  })

  it('refuses a signup with no code at all, even though the form asks first', async () => {
    const email = uniqueEmail('missing-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({ email, name: 'Mallory', inviteCode: '   ' })

    expect(error).toBeTruthy()
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
  })
})
