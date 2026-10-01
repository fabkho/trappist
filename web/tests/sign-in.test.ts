import { beforeAll, describe, expect, it } from 'vitest'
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
 * invite code is the only door in.
 */
describe('signing in with a mailed code', () => {
  let member: Member

  beforeAll(async () => {
    member = await signUpMember('Ida Testerin')
  })

  it('turns an address with no account into an invitation to sign up', async () => {
    const email = uniqueEmail('stranger')
    const auth = createAuth(newClient())

    const { error } = await auth.requestSignInCode(email)

    expect(error).toBe(
      'Zu dieser E-Mail gibt es noch kein Konto. Registriere dich mit deinem Einladungscode.',
    )
    expect(await accountExists(email)).toBe(false)
  })

  it('signs an existing member in on a phone that has never seen her', async () => {
    const client = newClient()
    const auth = createAuth(client)

    await emailCooldown()
    expect(await auth.requestSignInCode(member.email)).toEqual({ error: null })
    expect(await auth.verifyCode(member.email, await readMailedCode(member.email))).toEqual({
      error: null,
    })

    const { data } = await client.auth.getUser()
    expect(data.user?.id).toBe(member.id)
  })

  it('refuses a mistyped code and leaves the phone signed out', async () => {
    const client = newClient()
    const auth = createAuth(client)

    await emailCooldown()
    await auth.requestSignInCode(member.email)
    const mailed = await readMailedCode(member.email)

    const { error } = await auth.verifyCode(member.email, mistype(mailed))

    expect(error).toBe('Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.')
    const { data } = await client.auth.getSession()
    expect(data.session).toBeNull()
  })

  it('asks a member who taps resend twice to wait, in words she can read', async () => {
    const auth = createAuth(newClient())

    await emailCooldown()
    expect(await auth.requestSignInCode(member.email)).toEqual({ error: null })

    // The verify screen's resend button, tapped again straight away.
    const { error } = await auth.requestSignInCode(member.email)

    expect(error).toBe('Zu viele Versuche. Bitte warte einen Moment.')
  })
})
