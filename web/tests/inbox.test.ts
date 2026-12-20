import { beforeAll, describe, expect, it } from 'vitest'
import { createChat, newClientId } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { createInbox, messagePreview, PHONE_SHARED_PREVIEW } from '@/data/inbox'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers } from './support/conversation'

/**
 * The inbox through the data layer the inbox tab uses (#15): conversations by
 * last activity with the last line worded for the row and an unread count,
 * requests both ways (a decline never shown), the tab dot's counts, and the
 * conversation behind "Nachricht". In full in supabase/tests/messages_test.sql.
 */

describe('the inbox', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let dora: Member
  let eva: Member
  let fine: Member
  let withBerit: string
  let withCarla: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Inbox')
    berit = await signUpMember('Berit Inbox')
    carla = await signUpMember('Carla Inbox')
    dora = await signUpMember('Dora Inbox')
    eva = await signUpMember('Eva Inbox')
    fine = await signUpMember('Fine Inbox')
    for (const m of [ida, berit, carla, dora, eva, fine]) await completeMember(m)
    withBerit = await connectMembers(ida, berit)
    withCarla = await connectMembers(carla, ida)
  })

  it('lists her conversations, newest activity first, each with its last line and unread count', async () => {
    await createChat(ida.client).send(withBerit, 'Hallo Berit', newClientId())
    await createChat(carla.client).send(withCarla, 'Bringst du das Buch mit?', newClientId())
    await createChat(carla.client).send(withCarla, 'Bis Samstag!', newClientId())

    const { data, error } = await createInbox(ida.client).inbox()
    expect(error).toBeNull()
    const rows = data!.conversations.filter((c) => [withBerit, withCarla].includes(c.conversationId))
    expect(rows).toEqual([
      {
        kind: 'direct',
        conversationId: withCarla,
        memberId: carla.id,
        name: 'Carla Inbox',
        avatarUrl: null,
        departed: false,
        isHost: false,
        lastMessage: { kind: 'text', preview: 'Bis Samstag!', at: expect.any(String), mine: false },
        unread: 2,
        pinned: false,
        hidden: false,
      },
      {
        kind: 'direct',
        conversationId: withBerit,
        memberId: berit.id,
        name: 'Berit Inbox',
        avatarUrl: null,
        departed: false,
        isHost: false,
        lastMessage: { kind: 'text', preview: 'Hallo Berit', at: expect.any(String), mine: true },
        unread: 0,
        pinned: false,
        hidden: false,
      },
    ])
    expect(data!.unreadTotal).toBe(2)

    expect(await createInbox(ida.client).summary()).toEqual({
      data: { unreadTotal: 2, unreadConversations: 1, incomingRequests: 0, openInvitations: 0, hasNews: true },
      error: null,
    })

    await createChat(ida.client).markRead(withCarla)
    expect((await createInbox(ida.client).summary()).data).toMatchObject({ unreadTotal: 0, hasNews: false })
  })

  it('opens a new conversation with the system line, and words a shared number without it', async () => {
    const { data } = await createInbox(berit.client).inbox()
    const row = data!.conversations.find((c) => c.conversationId === withBerit)!
    expect(row.lastMessage).toMatchObject({ preview: 'Hallo Berit', mine: false })

    await createChat(berit.client).setPhone('0151 2345 6789')
    await createChat(berit.client).sharePhone(withBerit, newClientId())
    const after = (await createInbox(ida.client).inbox()).data!.conversations[0]
    expect(after).toMatchObject({
      conversationId: withBerit,
      lastMessage: { kind: 'phone_share', preview: PHONE_SHARED_PREVIEW, mine: false },
      unread: 1,
    })
    expect(JSON.stringify(after)).not.toContain('15123456789')
  })

  it('shows requests both ways, and never a decline', async () => {
    const asked = await createConnections(dora.client).request(ida.id)
    const asking = await createConnections(ida.client).request(eva.id)
    const declined = await createConnections(ida.client).request(fine.id)
    await createConnections(fine.client).respond(declined.data!.id!, false)

    const mine = (await createInbox(ida.client).inbox()).data!
    expect(mine.incoming).toEqual([
      {
        connectionId: asked.data!.id,
        memberId: dora.id,
        name: 'Dora Inbox',
        avatarUrl: null,
        city: 'Freiburg im Breisgau',
        isHost: false,
        requestedAt: expect.any(String),
      },
    ])
    expect(mine.outgoing.map((r) => [r.memberId, r.connectionId])).toEqual([
      [fine.id, declined.data!.id],
      [eva.id, asking.data!.id],
    ])
    expect((await createInbox(ida.client).summary()).data).toMatchObject({ incomingRequests: 1, hasNews: true })

    // Fine, who said no, sees nothing from Ida.
    const hers = (await createInbox(fine.client).inbox()).data!
    expect(hers.incoming).toEqual([])
    expect(hers.outgoing).toEqual([])

    // Answered and taken back with the connection calls, they leave the inbox.
    await createConnections(ida.client).respond(asked.data!.id!, true)
    await createConnections(ida.client).withdraw(asking.data!.id!)
    const after = (await createInbox(ida.client).inbox()).data!
    expect(after.incoming).toEqual([])
    expect(after.outgoing.map((r) => r.memberId)).toEqual([fine.id])
    expect(after.conversations[0]).toMatchObject({
      memberId: dora.id,
      lastMessage: { kind: 'system', preview: 'Ihr seid jetzt verbunden.', mine: false },
      unread: 0,
    })
  })

  it('finds the conversation behind "Nachricht", and none without a connection', async () => {
    expect(await createInbox(ida.client).conversationWith(berit.id)).toEqual({ data: withBerit, error: null })
    expect(await createInbox(berit.client).conversationWith(ida.id)).toEqual({ data: withBerit, error: null })
    expect(await createInbox(berit.client).conversationWith(carla.id)).toEqual({ data: null, error: null })
    expect(await createInbox(ida.client).conversationWith(fine.id)).toEqual({ data: null, error: null })
    expect(await createInbox(ida.client).conversationWith('not-an-id')).toEqual({ data: null, error: null })
  })
})

describe('the inbox row’s preview', () => {
  it.each([
    ['text', 'Hallo  du\nda', 'Hallo du da'],
    ['phone_share', null, 'Telefonnummer geteilt'],
    ['system', 'connected', 'Ihr seid jetzt verbunden.'],
  ] as const)('%s', (kind, body, preview) => {
    expect(messagePreview(kind, body)).toBe(preview)
  })
  it('a picture: "Foto" or "GIF", never a thumbnail', () => {
    expect(messagePreview('media', '', 'image')).toBe('Foto')
    expect(messagePreview('media', '', 'gif')).toBe('GIF')
  })
})
