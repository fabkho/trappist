import { describe, expect, it } from 'vitest'
import { createAuth } from '@/data/auth'
import {
  accountExists,
  createInviteCode,
  emailCooldown,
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

    expect(await auth.requestSignUpCode({ email, inviteCode: code, acceptedTerms: true })).toEqual({
      error: null,
    })

    expect(await auth.verifyCode(email, await readMailedCode(email))).toEqual({ error: null })

    const { data } = await client.auth.getUser()
    expect(data.user?.email).toBe(email)

    // The trigger's side of the bargain, seen through the API the app uses: a
    // profile waiting for the wizard — signup asks for no name (#7) and nothing
    // is complete yet — and an account that records the consent.
    const { data: profile } = await client
      .from('profiles')
      .select('name, completed_at')
      .eq('id', data.user!.id)
      .single()
    expect(profile).toEqual({ name: null, completed_at: null })

    const { data: account } = await client
      .from('accounts')
      .select('role, terms_accepted_at')
      .eq('id', data.user!.id)
      .single()
    expect(account?.role).toBe('member')
    expect(account?.terms_accepted_at).toBeTruthy()

    expect(await inviteCodeUses(code)).toBe(1)
  })

  it('mails another code when the member asks again from the verify screen', async () => {
    const code = await createInviteCode({ maxUses: 1 })
    const email = uniqueEmail('signup-resend')
    const client = newClient()
    const auth = createAuth(client)

    await auth.requestSignUpCode({ email, inviteCode: code, acceptedTerms: true })

    // Asking for the first code already created the account, so resending is
    // the plain sign-in request in both flows — there is no second signup.
    await emailCooldown()
    expect(await auth.requestCode(email)).toEqual({ kind: 'sent' })

    expect(await auth.verifyCode(email, await readMailedCode(email))).toEqual({ error: null })
    const { data } = await client.auth.getUser()
    expect(data.user?.email).toBe(email)
  })

  it('refuses a signup nobody agreed to, without mailing or creating anything', async () => {
    const code = await createInviteCode({ maxUses: 1 })
    const email = uniqueEmail('no-terms')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({
      email,
      inviteCode: code,
      acceptedTerms: false,
    })

    expect(error).toBe('Bitte stimm der Datenschutzerklärung zu.')
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
    expect(await inviteCodeUses(code)).toBe(0)
  })

  it('refuses a code nobody handed out, without mailing or creating anything', async () => {
    const email = uniqueEmail('unknown-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({
      email,
      inviteCode: 'NOSUCHCODE',
      acceptedTerms: true,
    })

    expect(error).toBe('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
  })

  it('refuses an expired code and leaves no account behind', async () => {
    const code = await createInviteCode({ expiresAt: new Date(Date.now() - 60_000) })
    const email = uniqueEmail('expired-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({
      email,
      inviteCode: code,
      acceptedTerms: true,
    })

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

    const { error } = await auth.requestSignUpCode({
      email,
      inviteCode: code,
      acceptedTerms: true,
    })

    expect(error).toBe('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    expect(await inviteCodeUses(code)).toBe(1)
  })

  it('refuses a signup with no code at all, even though the form asks first', async () => {
    const email = uniqueEmail('missing-code')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignUpCode({
      email,
      inviteCode: '   ',
      acceptedTerms: true,
    })

    expect(error).toBeTruthy()
    expect(await accountExists(email)).toBe(false)
    expect(await mailCount(email)).toBe(0)
  })
})
