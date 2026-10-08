import { beforeAll, describe, expect, it } from 'vitest'
import { createAdmin } from '@/data/admin'
import { ACCOUNT_BANNED, createAuth } from '@/data/auth'
import { createInbox } from '@/data/inbox'
import { createMembers } from '@/data/members'
import { createProfile } from '@/data/profile'
import { completeMember, signUpMember, type Member } from './support/member'
import {
  accountExists,
  createInviteCode,
  emailCooldown,
  mailCount,
  newClient,
  readMailedCode,
  sleep,
  sql,
} from './support/stack'

/** Asks for a code and reads the new mail, not an older one still in the box. */
async function codeFor(auth: ReturnType<typeof createAuth>, email: string) {
  await emailCooldown(email)
  const before = await mailCount(email)
  const asked = await auth.requestCode(email)
  for (let i = 0; i < 50 && (await mailCount(email)) <= before; i++) await sleep(100)
  return { asked, code: await readMailedCode(email) }
}

/**
 * A ban through the real stack (spec 4.6): what pgTAP cannot reach. Her old
 * access token is still valid for up to an hour, so PostgREST's pre-request
 * guard has to refuse it; GoTrue refuses her refresh and her next six-digit
 * code (auth.users.banned_until); her address cannot sign up again, not even
 * after her account is gone.
 */

describe('a ban', () => {
  let orga: Member
  let ida: Member
  let berit: Member

  beforeAll(async () => {
    orga = await signUpMember('Orga Testerin')
    await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    for (const m of [ida, berit]) await completeMember(m)
    expect(await createAdmin(orga.client).ban(berit.id)).toEqual({ error: null })
  })

  it('refuses every request she makes with the token she still holds', async () => {
    expect((await createInbox(berit.client).inbox()).error).toBe(ACCOUNT_BANNED)
    expect((await createMembers(berit.client).listMapMembers()).error).toBe(ACCOUNT_BANNED)
    expect((await createProfile(berit.client).getOwnProfile()).error).toBe(ACCOUNT_BANNED)
    expect((await createProfile(berit.client).setBio('Noch da?')).error).toBe(ACCOUNT_BANNED)

    const table = await berit.client.from('profiles').select('id').eq('id', berit.id)
    expect(table.error?.message).toBe('account_banned')
    expect(table.status).toBe(403)
  })

  it('hides her from everybody else at once', async () => {
    const map = (await createMembers(ida.client).listMapMembers()).data!
    expect(map.some((m) => m.id === berit.id)).toBe(false)
  })

  it('lets GoTrue refuse her refresh and her next code', async () => {
    const refreshed = await berit.client.auth.refreshSession()
    expect(refreshed.error).not.toBeNull()

    const auth = createAuth(newClient())
    // A mail still goes out (GoTrue does not say an address is banned before
    // the code is typed); the code itself is refused.
    const { asked, code } = await codeFor(auth, berit.email)
    expect(asked).toEqual({ kind: 'sent' })
    expect(await auth.verifyCode(berit.email, code)).toEqual({ error: ACCOUNT_BANNED })
  })

  it('blocks her address, also for a new account', async () => {
    await sql('delete from auth.users where id = $1', [berit.id])
    const inviteCode = await createInviteCode({ maxUses: 1 })
    const again = await createAuth(newClient()).requestSignUpCode({
      email: berit.email.toUpperCase(),
      inviteCode,
      acceptedTerms: true,
    })
    expect(again.error).not.toBeNull()
    expect(await accountExists(berit.email)).toBe(false)
  })

  it('is lifted by an unban: she signs in again', async () => {
    const auth = createAuth(newClient())
    const client = newClient()
    const ida2 = createAuth(client)
    await createAdmin(orga.client).ban(ida.id)
    const banned = await codeFor(auth, ida.email)
    expect(await auth.verifyCode(ida.email, banned.code)).toEqual({ error: ACCOUNT_BANNED })

    expect(await createAdmin(orga.client).unban(ida.id)).toEqual({ error: null })
    const back = await codeFor(ida2, ida.email)
    expect(back.asked).toEqual({ kind: 'sent' })
    expect(await ida2.verifyCode(ida.email, back.code)).toEqual({ error: null })
    expect((await createInbox(client).inbox()).error).toBeNull()
  })
})
