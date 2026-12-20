import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createChat } from '@/data/chat'
import { createChatList } from '@/data/chatList'
import { createConnections } from '@/data/connections'
import { useChatStore } from '@/stores/chat'
import { useInboxStore } from '@/stores/inbox'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sleep, sql } from './support/stack'

/**
 * Friends' chat list actions and live state (stores/inbox.ts, F4): pin order and rollback, pin many per row, hide and
 * unhide a 1:1, delete many (hide a 1:1, leave a group through the chat store) with partial success, conversation.state
 * and the hidden-row message rules, and the split between the stored rows and the visible list.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function say(from: Member, conversation: string, text: string) {
  const sent = await createChat(from.client).send(conversation, text, randomUUID())
  if (sent.error !== null) throw new Error(`Fixture message failed: ${sent.error}`)
  return sent.data
}

/** Makes one RPC refuse with `message`, passing every other call through to the real stack. */
function refuse(member: Member, rpcName: string, message: string, only?: (args?: Record<string, unknown>) => boolean) {
  const real = member.client.rpc.bind(member.client)
  const error = { message, details: '', hint: '', code: 'XX000' }
  vi.spyOn(member.client, 'rpc').mockImplementation(((fn: string, args?: Record<string, unknown>) => {
    if (fn === rpcName && (!only || only(args))) return Promise.resolve({ data: null, error })
    return real(fn as never, args as never)
  }) as never)
}

describe('the Friends chat list actions', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('pins optimistically, reorders above unpinned rows and persists; a refusal restores the row and its order', async () => {
    const [bea, anna, cora] = [await member('Bea Pin'), await member('Anna Pin'), await member('Cora Pin')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)
    await say(anna, annas, 'Älter')
    await sleep(10)
    await say(cora, coras, 'Neuer')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([coras, annas])

    const pinning = inbox.setPinned(annas, true)
    // Optimistic: the pinned older chat is above the newer unpinned one at once.
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])
    expect(inbox.conversations[0]).toMatchObject({ pinned: true })
    expect(await pinning).toBeNull()
    expect(inbox.actionError).toBeNull()
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])
    await inbox.load()
    const after = inbox.conversations
    expect(after.find((c) => c.conversationId === annas)).toMatchObject({ pinned: true })
    expect(after.find((c) => c.conversationId === coras)).toMatchObject({ pinned: false })

    refuse(bea, 'set_conversation_pin', 'message_conversation_unavailable')
    const failing = inbox.setPinned(annas, false)
    // Optimistic unpin: coras is newer and returns to the top.
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([coras, annas])
    expect(await failing).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.actionError).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ pinned: true })
  })

  it('pins many per row: a failed row is restored while succeeded rows stay pinned, and unknown ids are ignored', async () => {
    const [bea, anna, cora] = [await member('Bea Viele'), await member('Anna Viele'), await member('Cora Viele')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)
    await say(anna, annas, 'Anna')
    await sleep(10)
    await say(cora, coras, 'Cora')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)

    refuse(bea, 'set_conversation_pin', 'message_conversation_unavailable', (args) => args?.p_conversation === annas)
    const pinning = inbox.setPinnedMany([annas, coras, 'not-a-row', ''], true)
    expect(inbox.conversations).toHaveLength(2)
    expect(inbox.conversations.every((c) => c.pinned)).toBe(true)
    expect(await pinning).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.actionError).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ pinned: false })
    expect(inbox.conversations.find((c) => c.conversationId === coras)).toMatchObject({ pinned: true })
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([coras, annas])
  })

  it('hides optimistically with the unread out of the dot, then unhides and reads exact totals again', async () => {
    const [bea, anna] = [await member('Bea Versteckt'), await member('Anna Versteckt')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Eins')
    await say(anna, annas, 'Zwei')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.unreadTotal).toBe(2)
    expect(inbox.isEmpty).toBe(false)

    const hiding = inbox.hideChat(annas)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.unreadTotal).toBe(0)
    expect(await hiding).toBeNull()
    expect(inbox.actionError).toBeNull()
    // A hidden 1:1 stays in the stored rows (search, contact exclusion) but is no visible chat and not empty-state noise.
    expect(inbox.conversations.some((c) => c.conversationId === annas && c.hidden)).toBe(true)
    expect(inbox.visibleConversations).toEqual([])
    expect(inbox.isEmpty).toBe(true)

    const showing = inbox.unhideChat(annas)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false })
    expect(await showing).toBeNull()
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 2 })
    expect(inbox.visibleConversations.map((c) => c.conversationId)).toEqual([annas])
    expect(inbox.unreadTotal).toBe(2)
    expect(inbox.isEmpty).toBe(false)
  })

  it('restores a hidden row and the dot when hiding is refused', async () => {
    const [bea, anna] = [await member('Bea Offen'), await member('Anna Offen')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Hallo')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.unreadTotal).toBe(1)

    refuse(bea, 'hide_conversation', 'message_conversation_unavailable')
    const hiding = inbox.hideChat(annas)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.unreadTotal).toBe(0)
    expect(await hiding).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.actionError).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 1 })
    expect(inbox.unreadTotal).toBe(1)
  })

  it('deletes many per row: a hidden 1:1 stays hidden when the group leave fails and the failed group comes back', async () => {
    const [bea, anna, cora] = [await member('Bea Löscht'), await member('Anna Löscht'), await member('Cora Löscht')]
    const annas = await connectMembers(anna, bea)
    await connectMembers(cora, bea)
    await say(anna, annas, 'Direkt')
    const group = await makeGroup(bea, [anna, cora], 'F4 Löschen')
    await say(anna, group, 'Gruppe')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.unreadTotal).toBe(2)

    // A group can be pinned like a 1:1.
    expect(await inbox.setPinned(group, true)).toBeNull()
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ kind: 'group', pinned: true })

    const chat = useChatStore()
    const leave = vi.spyOn(chat, 'leaveGroup').mockResolvedValue('Diese Gruppe gibt es nicht mehr.')
    const deleting = inbox.deleteChats([annas, group])
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.conversations.some((c) => c.conversationId === group)).toBe(false)
    expect(inbox.unreadTotal).toBe(0)
    expect(await deleting).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(leave).toHaveBeenCalledWith(group)
    expect(inbox.actionError).toBe('Diese Gruppe gibt es nicht mehr.')
    // The direct hide succeeded and stays; only the failed group row is restored, with its unread back in the dot.
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ kind: 'group', unread: 1 })
    expect(inbox.unreadTotal).toBe(1)
  })

  it('deletes many per row: a group leave that succeeds stays gone when the direct hide fails', async () => {
    const [bea, anna, cora] = [await member('Bea Teil'), await member('Anna Teil'), await member('Cora Teil')]
    const annas = await connectMembers(anna, bea)
    await connectMembers(cora, bea)
    await say(anna, annas, 'Direkt')
    const group = await makeGroup(bea, [anna, cora], 'F4 Teil')
    await say(anna, group, 'Gruppe')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)

    refuse(bea, 'hide_conversation', 'message_conversation_unavailable')
    const leave = vi.spyOn(useChatStore(), 'leaveGroup').mockResolvedValue(null)
    const deleting = inbox.deleteChats([annas, group])
    expect(inbox.conversations.some((c) => c.conversationId === group)).toBe(false)
    expect(await deleting).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
    expect(leave).toHaveBeenCalledWith(group)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 1 })
    expect(inbox.conversations.some((c) => c.conversationId === group)).toBe(false)
    expect(inbox.unreadTotal).toBe(1)
  })

  it('takes the leave path when hideChat is called for a group', async () => {
    const [bea, anna, cora] = [await member('Bea Gruppe'), await member('Anna Gruppe'), await member('Cora Gruppe')]
    await connectMembers(anna, bea)
    await connectMembers(cora, bea)
    const group = await makeGroup(bea, [anna, cora], 'F4 Verlassen')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    const leave = vi.spyOn(useChatStore(), 'leaveGroup').mockResolvedValue(null)
    const hiding = inbox.hideChat(group)
    expect(inbox.conversations.some((c) => c.conversationId === group)).toBe(false)
    expect(await hiding).toBeNull()
    expect(leave).toHaveBeenCalledWith(group)
  })

  it('follows conversation.state for known and unknown rows, pin order, hidden on totals and hidden off reload', async () => {
    const [bea, anna, cora] = [await member('Bea Zustand'), await member('Anna Zustand'), await member('Cora Zustand')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)
    await say(anna, annas, 'Anna')
    await sleep(10)
    await say(cora, coras, 'Cora')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([coras, annas])
    expect(inbox.unreadTotal).toBe(2)

    inbox.applyEvent({ type: 'conversation.state', conversationId: annas, pinned: true, hidden: false })
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])
    expect(inbox.conversations[0]).toMatchObject({ pinned: true, hidden: false })
    expect(inbox.unreadTotal).toBe(2)

    inbox.applyEvent({ type: 'conversation.state', conversationId: annas, pinned: true, hidden: true })
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.unreadTotal).toBe(1)
    expect(inbox.visibleConversations.map((c) => c.conversationId)).toEqual([coras])

    // The database still has it visible and unread; another device's unhide carries no count, so the store reads again.
    expect(await createChatList(bea.client).setConversationPin(annas, true)).toEqual({ data: null, error: null })
    inbox.applyEvent({ type: 'conversation.state', conversationId: annas, pinned: true, hidden: false })
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false })
    expect(inbox.unreadTotal).toBe(1)
    await sleep(700)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 1, pinned: true })
    expect(inbox.unreadTotal).toBe(2)
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])

    // A conversation the list has not read yet: the event reads the list again.
    const dora = await member('Dora Zustand')
    const doras = await connectMembers(dora, bea)
    expect(inbox.conversations.some((c) => c.conversationId === doras)).toBe(false)
    inbox.applyEvent({ type: 'conversation.state', conversationId: doras, pinned: false, hidden: false })
    await sleep(700)
    expect(inbox.conversations.some((c) => c.conversationId === doras)).toBe(true)
  })

  it('un-hides a hidden 1:1 on message.new and reads the exact old unread count; message.read excludes muted and hidden rows', async () => {
    const [bea, anna] = [await member('Bea Neu'), await member('Anna Neu')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Alt eins')
    await say(anna, annas, 'Alt zwei')
    expect(await createChatList(bea.client).hideConversation(annas)).toEqual({ data: null, error: null })

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    expect(inbox.unreadTotal).toBe(0)
    expect(inbox.isEmpty).toBe(true)
    expect(inbox.visibleConversations).toEqual([])

    inbox.applyEvent({ type: 'message.new', message: await say(anna, annas, 'Drei') })
    // Visible at once, but not counted from 0: the read is authoritative for the old unread messages too.
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 0 })
    expect(inbox.unreadTotal).toBe(0)
    await sleep(700)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: false, unread: 3 })
    expect(inbox.unreadTotal).toBe(3)
    expect(inbox.isEmpty).toBe(false)

    // A hidden row contributes nothing to the dot; a read event there neither subtracts nor goes negative.
    inbox.applyEvent({ type: 'conversation.state', conversationId: annas, pinned: false, hidden: true })
    expect(inbox.unreadTotal).toBe(0)
    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(0)
    expect(inbox.conversations.find((c) => c.conversationId === annas)).toMatchObject({ hidden: true, unread: 0 })
    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(0)
  })

  it('keeps a muted group out of the dot on message.read and never lets the total go negative', async () => {
    const [bea, anna, cora] = [await member('Bea Stumm'), await member('Anna Stumm'), await member('Cora Stumm')]
    const annas = await connectMembers(anna, bea)
    await connectMembers(cora, bea)
    await say(anna, annas, 'Direkt')
    const group = await makeGroup(bea, [anna, cora], 'F4 Stumm')
    await sql(`update public.chat_group_members set muted_until = 'infinity' where conversation_id = $1 and member_id = $2`, [group, bea.id])
    await say(anna, group, 'Gruppe eins')
    await say(anna, group, 'Gruppe zwei')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ muted: true, unread: 2 })
    expect(inbox.unreadTotal).toBe(1)

    inbox.applyEvent({ type: 'message.read', conversationId: group, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ unread: 0 })
    expect(inbox.unreadTotal).toBe(1)

    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(0)
    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(0)
  })

  it('accepts optimistically below pinned rows, and ignores the pending accept row in selection actions', async () => {
    const [bea, anna, dora] = [await member('Bea Neu Annehmen'), await member('Anna Annehmen'), await member('Dora Annehmen')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Hallo')
    expect(await createChatList(bea.client).setConversationPin(annas, true)).toEqual({ data: null, error: null })
    const ask = await createConnections(dora.client).request(bea.id)
    if (ask.error !== null) throw new Error(`Fixture request failed: ${ask.error}`)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations[0]).toMatchObject({ conversationId: annas, pinned: true })

    const real = bea.client.rpc.bind(bea.client)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(bea.client, 'rpc').mockImplementation((async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'respond_connection') await gate
      return real(fn as never, args as never)
    }) as never)

    const accepting = inbox.accept(ask.data!.id!)
    // The optimistic direct chat is unpinned, so it stands below the pinned row, not above it.
    expect(inbox.conversations[0]).toMatchObject({ conversationId: annas, pinned: true })
    const pending = inbox.conversations.find((c) => c.conversationId === '')
    expect(pending).toMatchObject({ pending: true, pinned: false, hidden: false })
    expect(inbox.conversations.indexOf(pending!)).toBe(1)

    expect(await inbox.setPinned('', true)).toBeNull()
    expect(await inbox.setPinnedMany([''], true)).toBeNull()
    expect(await inbox.deleteChats([''])).toBeNull()
    expect(inbox.conversations.find((c) => c.conversationId === '')).toMatchObject({ pending: true, pinned: false })

    release()
    await accepting
    expect(inbox.conversations.some((c) => c.conversationId === '')).toBe(false)
    expect(inbox.conversations.some((c) => c.kind === 'direct' && c.memberId === dora.id)).toBe(true)
  })
})
