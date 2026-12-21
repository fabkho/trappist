import { beforeAll, describe, expect, it } from 'vitest'
import { ACCOUNT_ERROR_KEYS, createAccount, translateAccountError } from '@/data/account'
import { createAdmin } from '@/data/admin'
import { createChat, newClientId } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { createInbox } from '@/data/inbox'
import { createMembers, MEMBER_UNAVAILABLE } from '@/data/members'
import { createProfile } from '@/data/profile'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql, withHost } from './support/stack'

/**
 * Every account is public by default and any account (member, admin or host)
 * hides and shows itself (spec 4.5, Einstellungen "Für Mitglieder sichtbar"),
 * through the data layer against the real stack. Every rule is covered in full
 * by supabase/tests/hidden_admin_test.sql; here each call a screen makes is
 * walked once, with the German it shows.
 */

/** Made an admin the way the README says: server-side, no token. */
const makeAdmin = (m: Member) => sql(`update public.accounts set role = 'admin' where id = $1`, [m.id])

describe('hiding a profile', () => {
  let fabi: Member
  let mia: Member
  let lea: Member
  let conversationId: string

  beforeAll(async () => {
    fabi = await signUpMember('Fabi Verborgen')
    mia = await signUpMember('Mia Testerin')
    lea = await signUpMember('Lea Testerin')
    for (const m of [fabi, mia, lea]) await completeMember(m)
    await makeAdmin(fabi)
    conversationId = await connectMembers(fabi, lea)
  })

  it('is visible by default, and a member hides and shows herself', async () => {
    expect(await createAccount(fabi.client).getHidden()).toEqual({ data: false, error: null })

    const account = createAccount(mia.client)
    expect(await account.getHidden()).toEqual({ data: false, error: null })
    expect(await account.setHidden(true)).toEqual({ data: true, error: null })
    expect(await account.getHidden()).toEqual({ data: true, error: null })
    expect((await createMembers(fabi.client).listMapMembers()).data!.some((m) => m.id === mia.id)).toBe(false)

    expect(await account.setHidden(false)).toEqual({ data: false, error: null })
    expect((await createMembers(fabi.client).listMapMembers()).data!.some((m) => m.id === mia.id)).toBe(true)
  })

  it('lets the host hide and show herself too', async () => {
    const hanna = await signUpMember('Hanna Gastgeberin')
    await completeMember(hanna)
    await makeAdmin(hanna)
    await withHost(hanna.id, async () => {
      const account = createAccount(hanna.client)
      expect(await account.setHidden(true)).toEqual({ data: true, error: null })
      expect(await account.getHidden()).toEqual({ data: true, error: null })
      expect((await createMembers(mia.client).listMapMembers()).data!.some((m) => m.id === hanna.id)).toBe(false)

      expect(await account.setHidden(false)).toEqual({ data: false, error: null })
      expect((await createMembers(mia.client).listMapMembers()).data!.some((m) => m.id === hanna.id)).toBe(true)
    })
  })

  it('hides the admin from members, and he still sees them', async () => {
    const account = createAccount(fabi.client)
    expect(await account.setHidden(true)).toEqual({ data: true, error: null })
    expect(await account.getHidden()).toEqual({ data: true, error: null })
    expect((await createProfile(fabi.client).getOwnProfile()).data?.isHidden).toBe(true)

    const miaSees = createMembers(mia.client)
    const map = (await miaSees.listMapMembers()).data!
    expect(map.some((m) => m.id === fabi.id)).toBe(false)
    expect(await miaSees.getMemberProfile(fabi.id)).toEqual({ data: null, error: MEMBER_UNAVAILABLE })
    expect((await createConnections(mia.client).request(fabi.id)).error).toBe(
      'Dieses Mitglied ist gerade nicht zu erreichen.',
    )

    const fabiSees = createMembers(fabi.client)
    const his = (await fabiSees.listMapMembers()).data!
    expect(his.some((m) => m.id === mia.id)).toBe(true)
    expect(his.find((m) => m.isMe)?.id).toBe(fabi.id)
    expect((await fabiSees.getMemberProfile(mia.id)).data?.name).toBe('Mia Testerin')
    expect((await createConnections(fabi.client).request(mia.id)).error).toBe(
      'Du bist für Mitglieder ausgeblendet. Mach dich in den Einstellungen sichtbar, um jemanden anzufragen.',
    )
  })

  it('keeps his conversations: both still read and write, his sheet does not open', async () => {
    const leaInbox = (await createInbox(lea.client).inbox()).data!
    expect(leaInbox.conversations.find((c) => c.conversationId === conversationId)?.name).toBe('Fabi Verborgen')
    const sent = await createChat(lea.client).send(conversationId, 'Noch da?', newClientId())
    expect(sent.error).toBeNull()
    expect((await createChat(fabi.client).send(conversationId, 'Ja.', newClientId())).error).toBeNull()
    expect(await createMembers(lea.client).getMemberProfile(fabi.id)).toEqual({ data: null, error: MEMBER_UNAVAILABLE })
  })

  it('shows him to the Orga, marked, and in his export', async () => {
    const orga = createAdmin(fabi.client)
    const rows = (await orga.members({ filter: 'admin' })).data!
    expect(rows.find((r) => r.id === fabi.id)?.hidden).toBe(true)
    expect((await orga.member(fabi.id)).data?.hidden).toBe(true)
    expect((await orga.member(mia.id)).data?.hidden).toBe(false)
    expect((await createAccount(fabi.client).exportData()).data?.data.account.hidden).toBe(true)
  })

  it('shows him again', async () => {
    expect(await createAccount(fabi.client).setHidden(false)).toEqual({ data: false, error: null })
    const map = (await createMembers(mia.client).listMapMembers()).data!
    expect(map.some((m) => m.id === fabi.id)).toBe(true)
    expect((await createMembers(mia.client).getMemberProfile(fabi.id)).data?.name).toBe('Fabi Verborgen')

    const log = (await createAdmin(fabi.client).logEntries()).data ?? []
    expect(
      log
        .filter((l) => l.actorId === fabi.id && l.targetId === fabi.id && l.action.startsWith('profile_'))
        .map((l) => l.action),
    ).toEqual(['profile_shown', 'profile_hidden'])
  })

  it('has German for the account refusals, without admin-only hiding rules', () => {
    expect(translateAccountError('account_last_admin')).toBe(
      'Du bist die einzige Organisatorin. Mach zuerst eine andere zur Admin, dann kannst du dein Konto löschen.',
    )
    expect(translateAccountError('not_signed_in')).toBe('Bitte melde dich noch einmal an.')
    expect(translateAccountError('account_banned')).toBe('Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.')
    expect(ACCOUNT_ERROR_KEYS).not.toContain('admin_only')
    expect(ACCOUNT_ERROR_KEYS).not.toContain('host_cannot_hide')
  })
})
