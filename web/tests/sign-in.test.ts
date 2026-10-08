import { beforeEach, describe, expect, it } from 'vitest'
import { createAuth } from '@/data/auth'
import { signUpMember, type Member } from './support/member'
import {
  accountExists,
  emailCooldown,
  mistype,
  newClient,
  readMailedCode,
  uniqueEmail,
} from './support/stack'

/**
 * Signing in is the same six-digit code as signing up (spec 4.1 U4). The rule
 * worth holding onto is that it must never quietly create an account: the
 * invite code is the only door in. The entry screen asks for the address alone,
 * so this call is also what decides whether a member is signing in or about to
 * sign up.
 */
describe('signing in with a mailed code', () => {
  let member: Member

  // A fresh member per test: she has had no mail yet, so no test waits out the
  // cooldown of the one before.
  beforeEach(async () => {
    member = await signUpMember('Ida Testerin')
  })

  it('sends an address with no account on to signup instead of failing', async () => {
    const email = uniqueEmail('stranger')
    const auth = createAuth(newClient())

    // Not an error a member reads: the screen moves her to the invite-code step
    // (spec 4.1 U1), and nothing has been created on the way there.
    expect(await auth.requestCode(email)).toEqual({ kind: 'unknownEmail' })
    expect(await accountExists(email)).toBe(false)
  })

  it('signs an existing member in on a phone that has never seen her', async () => {
    const client = newClient()
    const auth = createAuth(client)

    await emailCooldown(member.email)
    expect(await auth.requestCode(member.email)).toEqual({ kind: 'sent' })
    expect(await auth.verifyCode(member.email, await readMailedCode(member.email))).toEqual({
      error: null,
    })

    const { data } = await client.auth.getUser()
    expect(data.user?.id).toBe(member.id)
  })

  it('refuses a mistyped code and leaves the phone signed out', async () => {
    const client = newClient()
    const auth = createAuth(client)

    await emailCooldown(member.email)
    await auth.requestCode(member.email)
    const mailed = await readMailedCode(member.email)

    const { error } = await auth.verifyCode(member.email, mistype(mailed))

    expect(error).toBe('Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.')
    const { data } = await client.auth.getSession()
    expect(data.session).toBeNull()
  })

  it('asks a member who taps resend twice to wait, in words she can read', async () => {
    const auth = createAuth(newClient())

    await emailCooldown(member.email)
    expect(await auth.requestCode(member.email)).toEqual({ kind: 'sent' })

    // The verify screen's resend button, tapped again straight away.
    expect(await auth.requestCode(member.email)).toEqual({
      kind: 'error',
      message: 'Zu viele Versuche. Bitte warte einen Moment.',
    })
  })
})
