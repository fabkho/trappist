import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { messageBookPayload, newBookDraft } from '@/data/bookMoment'
import { createChat, newClientId } from '@/data/chat'
import { createChatAdapter, createGroupAdapter, createGroups } from '@/data/groups'
import { createInbox } from '@/data/inbox'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'

/**
 * The client's group calls against the real stack (docs/plans/groups.md, G3): what `group_info`, the inbox row, the
 * messages, the reply fetch and the reactions give the app for a group, the roles and leaving, and the layer's adapter on
 * top. The rules (who may, windows, blocks) are pgTAP's; this proves the client reads and sends what they let through.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

describe('a group, read and written by its members', () => {
  let ida: Member
  let berit: Member
  let clara: Member
  let group: string

  beforeAll(async () => {
    ida = await member('Ida Gruppe')
    berit = await member('Berit Gruppe')
    clara = await member('Clara Gruppe')
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    group = await makeGroup(ida, [berit, clara], 'Krimi-Runde')
  })

  it('reads the group: its title, her role and the members she sees', async () => {
    const { data, error } = await createGroups(ida.client).info(group)
    expect(error).toBeNull()
    expect(data).toMatchObject({ kind: 'group', conversationId: group, name: 'Krimi-Runde', role: 'admin', canManage: true, memberCount: 3, history: 'since_join', book: null })
    expect(data!.members.map((m) => [m.name, m.role]).sort()).toEqual([['Berit Gruppe', 'member'], ['Clara Gruppe', 'member'], ['Ida Gruppe', 'admin']])
    const seenByBerit = (await createGroups(berit.client).info(group)).data!
    expect(seenByBerit).toMatchObject({ role: 'member', canManage: false })
  })

  it('refuses a stranger and a group that is none, in German', async () => {
    const stranger = await member('Stefan Fremd')
    expect((await createGroups(stranger.client).info(group)).error).toBe('Diese Gruppe gibt es nicht mehr.')
    expect((await createGroups(ida.client).info(randomUUID())).error).toBe('Diese Gruppe gibt es nicht mehr.')
    expect((await createGroups(ida.client).info('not-an-id')).error).toBe('Diese Gruppe gibt es nicht mehr.')
  })

  it('lists the group in the inbox with its faces, its count and the last line\'s sender', async () => {
    expect((await createChat(berit.client).send(group, 'Wer hat den Täter erraten?', newClientId())).error).toBeNull()
    const { data } = await createInbox(ida.client).inbox()
    const row = data!.conversations.find((c) => c.conversationId === group)
    expect(row).toMatchObject({ kind: 'group', name: 'Krimi-Runde', memberCount: 3, unread: 1, muted: false, bookCover: null })
    if (row?.kind !== 'group') throw new Error('not a group row')
    expect(row.faces.map((f) => f.name).sort()).toEqual(['Berit Gruppe', 'Clara Gruppe'])
    expect(row.lastMessage).toMatchObject({ kind: 'text', preview: 'Berit: Wer hat den Täter erraten?', mine: false })
    // Hers shows as the line alone; the list puts „Du: “ before it.
    const hers = await createInbox(berit.client).inbox()
    expect(hers.data!.conversations.find((c) => c.conversationId === group)).toMatchObject({ unread: 0, lastMessage: { preview: 'Wer hat den Täter erraten?', mine: true } })
  })

  it('words the system line of the group\'s creation from its people', async () => {
    const { data } = await createInbox(clara.client).inbox()
    const messages = await createChat(clara.client).messages(group)
    const creation = messages.data!.messages.find((m) => m.kind === 'system')
    expect(creation).toMatchObject({ body: 'group_created', actorId: ida.id, subjectId: null })
    expect(data!.conversations.some((c) => c.conversationId === group)).toBe(true)
  })

  it('pages the messages, reads the reply\'s original and the reactions through the group\'s own reads', async () => {
    const original = (await createChat(berit.client).send(group, 'Mein Tipp: der Gärtner.', newClientId())).data!
    const answer = (await createChat(clara.client).send(group, 'Nie im Leben!', newClientId(), original.id)).data!
    expect(answer.replyTo).toBe(original.id)
    expect((await createChat(ida.client).message(original.id)).data).toMatchObject({ id: original.id, body: 'Mein Tipp: der Gärtner.' })
    expect((await createChat(ida.client).message(randomUUID())).data).toBeNull()

    expect((await createChat(ida.client).react(original.id, ida.id, '🔥')).error).toBeNull()
    expect((await createChat(clara.client).react(original.id, clara.id, '🔥')).error).toBeNull()
    const seen = await createChat(berit.client).reactions(group)
    expect(seen.data).toEqual(expect.arrayContaining([
      { messageId: original.id, accountId: ida.id, emoji: '🔥' },
      { messageId: original.id, accountId: clara.id, emoji: '🔥' },
    ]))
    // A stranger reads neither.
    const stranger = await member('Sabine Fremd')
    expect((await createChat(stranger.client).message(original.id)).data).toBeNull()
    expect((await createChat(stranger.client).reactions(group)).error).not.toBeNull()
  })

  it('marks a group read by her cursor, once, and counts nothing unread after', async () => {
    const before = (await createInbox(clara.client).inbox()).data!.conversations.find((c) => c.conversationId === group)!
    expect(before.unread).toBeGreaterThan(0)
    const page = (await createChat(clara.client).messages(group)).data!.messages
    const read = await createChat(clara.client).markRead(group, page[0]!.createdAt)
    expect(read.error).toBeNull()
    const after = (await createInbox(clara.client).inbox()).data!.conversations.find((c) => c.conversationId === group)!
    expect(after.unread).toBe(0)
  })

  it('refuses a phone number in a group', async () => {
    const shared = await createChat(ida.client).sharePhone(group, randomUUID())
    expect(shared.error).toBe('Deine Nummer teilst du nur in Chats zu zweit.')
  })

  it('lets an admin make a member admin and take it back, and the last one stays', async () => {
    const groups = createGroups(ida.client)
    expect((await groups.setAdmin(group, berit.id, true)).error).toBeNull()
    expect((await createGroups(berit.client).info(group)).data).toMatchObject({ role: 'admin', canManage: true })
    expect((await groups.setAdmin(group, berit.id, false)).error).toBeNull()
    expect((await createGroups(berit.client).setAdmin(group, ida.id, false)).error).toBe('Das dürfen nur Admins.')
    expect((await groups.setAdmin(group, ida.id, false)).error).toBe('Die Gruppe braucht mindestens einen Admin.')
  })

  it('has the layer\'s adapter read it and the group\'s adapter answer in the contract\'s shape', async () => {
    const adapter = createGroupAdapter(clara.client)
    const answer = await adapter.group(group)
    expect(answer.ok).toBe(true)
    if (!answer.ok) return
    expect(answer.value).toMatchObject({ title: 'Krimi-Runde', myRole: 'member', muted: null })
    expect(answer.value.members.map((m) => m.id).sort()).toEqual([ida.id, berit.id, clara.id].sort())
    const refused = await adapter.group(randomUUID())
    expect(refused).toEqual({ ok: false, error: 'Diese Gruppe gibt es nicht mehr.', retryable: false })
  })

  it('sends, pages and marks read through the chat adapter, and reports a refusal as the contract\'s Result', async () => {
    const adapter = createChatAdapter(berit.client, {
      me: () => berit.id,
      live: () => () => undefined,
      storage: { get: () => null, set: () => undefined, remove: () => undefined },
    })
    const sent = await adapter.send({ conversationId: group, chapterId: null, clientId: newClientId(), kind: 'text', body: 'Über den Adapter', replyTo: null, spoiler: false, createdAt: new Date().toISOString() })
    expect(sent.ok).toBe(true)
    if (!sent.ok) return
    expect(sent.value).toMatchObject({ conversationId: group, kind: 'text', body: 'Über den Adapter', senderId: berit.id, chapterId: null })
    const page = await adapter.page({ conversationId: group, chapterId: null, limit: 3 })
    expect(page.ok && page.value.map((r) => r.body)).toContain('Über den Adapter')
    expect((await adapter.markRead({ conversationId: group, chapterId: null, upTo: sent.value.createdAt })).ok).toBe(true)
    expect(adapter.can('write', group)).toBe(true)
    const stranger = await member('Sven Fremd')
    const refused = await createChatAdapter(stranger.client, { me: () => stranger.id, live: () => () => undefined, storage: { get: () => null, set: () => undefined, remove: () => undefined } })
      .send({ conversationId: group, chapterId: null, clientId: newClientId(), kind: 'text', body: 'Hallo', replyTo: null, spoiler: false, createdAt: new Date().toISOString() })
    expect(refused).toEqual({ ok: false, error: 'Dieses Gespräch ist gerade nicht verfügbar.', retryable: false })
  })

  it('names those who left or were removed (D8), and nobody the caller may not see', async () => {
    const [anna, bea, cora, dora] = [await member('Anna Früher'), await member('Bea Früher'), await member('Cora Früher'), await member('Dora Früher')]
    for (const other of [bea, cora, dora]) await connectMembers(anna, other)
    const g = await makeGroup(anna, [bea, cora, dora], 'Frühere Runde')
    for (const [who, text] of [[bea, 'Bea war da'], [cora, 'Cora auch'], [dora, 'Dora schweigt nie']] as const) await createChat(who.client).send(g, text, newClientId())
    expect((await createGroups(bea.client).leave(g)).error).toBeNull()
    expect((await anna.client.rpc('remove_group_member', { p_conversation: g, p_member: cora.id })).error).toBeNull()

    const info = (await createGroups(dora.client).info(g)).data!
    expect(info.formerMembers.map((m) => [m.name, m.leftReason]).sort()).toEqual([['Bea Früher', 'left'], ['Cora Früher', 'removed']])
    expect(info.members.map((m) => m.name).sort()).toEqual(['Anna Früher', 'Dora Früher'])

    // A block either way takes her out of the list; the deleted keep the neutral word (no row at all).
    expect((await dora.client.rpc('block_member', { p_member: bea.id })).error).toBeNull()
    expect((await createGroups(dora.client).info(g)).data!.formerMembers.map((m) => m.name)).toEqual(['Cora Früher'])
    expect((await createGroups(anna.client).info(g)).data!.formerMembers).toHaveLength(2)
  })

  it('carries a book card in a group: sent by a member, read in the page, and the list row reads it', async () => {
    const [anna, bea, cora] = [await member('Anna Karte'), await member('Bea Karte'), await member('Cora Karte')]
    await connectMembers(anna, bea)
    await connectMembers(anna, cora)
    const g = await makeGroup(anna, [bea, cora], 'Karten-Runde')
    const draft = { ...newBookDraft(), book: { title: 'Middlemarch', author: 'George Eliot', source: null, isbn: null, blurb: null }, page: '120', pageCount: '380' }
    const sent = await createChat(bea.client).sendBook(g, messageBookPayload(draft, null), 'Das zieht sich.', newClientId())
    expect(sent.error).toBeNull()
    const page = (await createChat(cora.client).messages(g)).data!.messages
    expect(page[0]).toMatchObject({ kind: 'book', body: 'Das zieht sich.', book: { title: 'Middlemarch', progressPage: 120 } })
    const row = (await createInbox(cora.client).inbox()).data!.conversations.find((c) => c.conversationId === g)
    expect(row).toMatchObject({ kind: 'group', lastMessage: { kind: 'book', preview: 'Bea: Lesestand: Middlemarch, S. 120' } })
  })

  it('lets a member leave: the group leaves her list, she reads nothing, the others see a quiet line', async () => {
    const leaver = await member('Lotte Geht')
    await connectMembers(ida, leaver)
    const g = await makeGroup(ida, [berit, leaver], 'Kurze Runde')
    expect((await createGroups(leaver.client).leave(g)).error).toBeNull()
    expect((await createInbox(leaver.client).inbox()).data!.conversations.some((c) => c.conversationId === g)).toBe(false)
    expect((await createGroups(leaver.client).info(g)).error).toBe('Diese Gruppe gibt es nicht mehr.')
    const lines = (await createChat(ida.client).messages(g)).data!.messages.filter((m) => m.kind === 'system').map((m) => [m.body, m.actorId])
    expect(lines).toContainEqual(['group_left', leaver.id])
    expect((await createGroups(leaver.client).leave(g)).error).not.toBeNull()
  })
})
