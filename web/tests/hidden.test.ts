import { beforeAll, describe, expect, it } from 'vitest'
import { createAccount, translateAccountError } from '@/data/account'
import { createAdmin } from '@/data/admin'
import { createChat, newClientId } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { createInbox } from '@/data/inbox'
import { createMembers, MEMBER_UNAVAILABLE } from '@/data/members'
import { createProfile } from '@/data/profile'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql } from './support/stack'

/**
 * An admin hides her profile from members (spec 4.5, Einstellungen "Für
 * Mitglieder sichtbar"), through the data layer against the real stack. Every
 * rule is covered in full by supabase/tests/hidden_admin_test.sql; here each
 * call a screen makes is walked once, with the German it shows.
 */

/** Made an admin the way the README says: server-side, no token. */
const makeAdmin = (m: Member) => sql(`update public.accounts set role = 'admin' where id = $1`, [m.id])

describe('hiding an admin', () => {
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

  it('is visible by default, and a member cannot hide herself', async () => {
    expect(await createAccount(fabi.client).getHidden()).toEqual({ data: false, error: null })
    expect(await createAccount(mia.client).setHidden(true)).toEqual({
      data: null,
      error: 'Ausblenden kann sich nur die Orga.',
    })
    expect(await createAccount(mia.client).getHidden()).toEqual({ data: false, error: null })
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
  })

  it('has German for the refusals', () => {
    expect(translateAccountError('host_cannot_hide')).toBe(
      'Als Gastgeberin bleibst du für alle sichtbar: Mitglieder müssen dich erreichen können.',
    )
  })
})
