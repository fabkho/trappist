import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { messageBookPayload, newBookDraft } from '@/data/bookMoment'
import { createAdmin } from '@/data/admin'
import { createChat, newClientId } from '@/data/chat'
import { createInbox } from '@/data/inbox'
import { useChatStore } from '@/stores/chat'
import { useInboxStore } from '@/stores/inbox'
import { useRealtimeStore } from '@/stores/realtime'
import { useSessionStore } from '@/stores/session'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sleep, sql } from './support/stack'

/**
 * The chat store with a group (stores/chat.ts, docs/plans/groups.md, G3): a group opened by its address alone, its thread
 * through the layer's rules, the names the page draws over runs, no „Gelesen“, her cursor instead of read marks, a message
 * sent and one received over the real live channel, the member who is taken out while it is open, leaving. Against the
 * stack; the rules of who may are pgTAP's.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

/** Waits (polling) until `check` is true, or fails with `what`. */
async function until(check: () => boolean, what: string, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return
    await sleep(50)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

/** A device for `who`: her client behind the stores, signed in. */
function launchAs(who: Member) {
  launchApp(newDevice(), { backend: who.client })
  // The queue keeps a clock for the tabs that are gone; the stand-in window has none of its own.
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: who.id } as never
  return { chat: useChatStore(), inbox: useInboxStore(), live: useRealtimeStore() }
}

describe('a group in the chat store', () => {
  afterEach(async () => {
    await useRealtimeStore().stop()
    closeApp()
  })

  it('opens by its address alone: the group\'s head, its messages, the system line with its people, no „Gelesen“', async () => {
    const [ida, berit, clara] = [await member('Ida Store'), await member('Berit Store'), await member('Clara Store')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Krimi-Runde')
    await createChat(berit.client).send(group, 'Hallo zusammen', newClientId())
    await createChat(ida.client).send(group, 'Willkommen', newClientId())

    const { chat } = launchAs(ida)
    await chat.open(group)
    expect(chat.status).toBe('ready')
    expect(chat.group).toMatchObject({ kind: 'group', name: 'Krimi-Runde', memberCount: 3, role: 'admin' })
    expect(chat.direct).toBeNull()
    expect(chat.memberById.get(berit.id)?.name).toBe('Berit Store')

    const created = chat.items.find((i) => i.kind === 'system')!
    expect(created).toMatchObject({ body: 'group_created', actorId: ida.id, subjectId: null })
    expect(chat.items.filter((i) => i.kind === 'text').map((i) => [i.body, i.mine, i.senderId === berit.id])).toEqual([
      ['Hallo zusammen', false, true],
      ['Willkommen', true, false],
    ])
    // Receipts are 1:1: a group has none, whatever its members read.
    await createChat(berit.client).markRead(group, new Date().toISOString())
    await chat.catchUp()
    expect(chat.readKey).toBeNull()
  })

  it('says a conversation that is neither a 1:1 nor a group of hers is not there, in the 1:1\'s sentence', async () => {
    const stranger = await member('Stefan Nirgends')
    const { chat } = launchAs(stranger)
    await chat.open(randomUUID())
    expect(chat.status).toBe('unavailable')
    expect(chat.error).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
  })

  it('refuses a group she is not in', async () => {
    const [ida, berit, cora, outsider] = [await member('Ida Draußen'), await member('Berit Draußen'), await member('Cora Draußen'), await member('Olga Draußen')]
    await connectMembers(ida, berit)
    await connectMembers(ida, cora)
    const group = await makeGroup(ida, [berit, cora], 'Zu')
    const { chat } = launchAs(outsider)
    await chat.open(group)
    expect(chat.status).toBe('unavailable')
  })

  it('sends in a group: shown at once as hers, then stored, and the others read it with her name', async () => {
    const [ida, berit, clara] = [await member('Ida Sendet'), await member('Berit Sendet'), await member('Clara Sendet')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Sende-Runde')

    const { chat } = launchAs(ida)
    await chat.open(group)
    chat.attach(ida.id)
    expect(chat.send('Guten Abend')).toBe(true)
    expect(chat.items.some((i) => i.body === 'Guten Abend' && i.mine)).toBe(true)
    await until(() => chat.items.some((i) => i.body === 'Guten Abend' && i.delivery === 'sent'), 'her message stored')
    const stored = (await createChat(berit.client).messages(group)).data!.messages.find((m) => m.body === 'Guten Abend')!
    expect(stored.senderId).toBe(ida.id)
  })

  it('receives a member\'s message over the live channel and puts it in the thread', async () => {
    const [ida, berit, clara] = [await member('Ida Live'), await member('Berit Live'), await member('Clara Live')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Live-Runde')

    const { chat, live } = launchAs(ida)
    chat.attach(ida.id)
    await live.start(ida.id)
    await chat.open(group)
    await until(() => live.status === 'live', 'the channel')
    await createChat(clara.client).send(group, 'Gerade eben', newClientId())
    await until(() => chat.items.some((i) => i.body === 'Gerade eben'), 'the live message')
    expect(chat.items.find((i) => i.body === 'Gerade eben')).toMatchObject({ mine: false, senderId: clara.id })
  })

  it('follows the Orga\'s hide and show of a message without a reload (message.hidden, D7)', async () => {
    const [ida, berit, clara, orga] = [await member('Ida Hide'), await member('Berit Hide'), await member('Clara Hide'), await member('Orga Hide')]
    await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Hide-Runde')
    const sent = await createChat(clara.client).send(group, 'Das geht zu weit', newClientId())
    const messageId = sent.data!.id

    const { chat, live } = launchAs(ida)
    chat.attach(ida.id)
    await live.start(ida.id)
    await chat.open(group)
    await until(() => live.status === 'live', 'the channel')
    expect(chat.items.find((i) => i.id === messageId)).toMatchObject({ body: 'Das geht zu weit', hidden: false })

    // Hidden: blank for her, at once, no reload.
    expect(await createAdmin(orga.client).hideMessage(messageId)).toEqual({ error: null })
    await until(() => chat.items.find((i) => i.id === messageId)?.hidden === true, 'the hide')
    expect(chat.items.find((i) => i.id === messageId)).toMatchObject({ body: '', kind: 'text', media: null, mine: false })

    // Shown again: her copy reads that one message again.
    expect(await createAdmin(orga.client).unhideMessage(messageId)).toEqual({ error: null })
    await until(() => chat.items.find((i) => i.id === messageId)?.hidden === false, 'the show')
    expect(chat.items.find((i) => i.id === messageId)).toMatchObject({ body: 'Das geht zu weit', kind: 'text' })
  })

  it('keeps the author\'s own words under the line when the Orga hides her message', async () => {
    const [ida, berit, clara, orga] = [await member('Ida Own'), await member('Berit Own'), await member('Clara Own'), await member('Orga Own')]
    await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Own-Runde')
    const sent = await createChat(clara.client).send(group, 'Meine Worte', newClientId())

    const { chat, live } = launchAs(clara)
    chat.attach(clara.id)
    await live.start(clara.id)
    await chat.open(group)
    await until(() => live.status === 'live', 'the channel')
    await createAdmin(orga.client).hideMessage(sent.data!.id)
    await until(() => chat.items.find((i) => i.id === sent.data!.id)?.hidden === true, 'the hide')
    expect(chat.items.find((i) => i.id === sent.data!.id)).toMatchObject({ body: 'Meine Worte', mine: true })
  })

  it('moves her cursor when she reads, once per new line, and the list shows nothing unread', async () => {
    const [ida, berit, clara] = [await member('Ida Gelesen'), await member('Berit Gelesen'), await member('Clara Gelesen')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Lese-Runde')
    await createChat(berit.client).send(group, 'Eins', newClientId())
    await createChat(clara.client).send(group, 'Zwei', newClientId())
    const unread = async () => (await createInbox(ida.client).inbox()).data!.conversations.find((c) => c.conversationId === group)!.unread
    expect(await unread()).toBe(2)

    const { chat } = launchAs(ida)
    await chat.open(group)
    chat.setVisible(true)
    await sleep(700)
    expect(await unread()).toBe(0)
  })

  it('learns from group.changed that she was taken out: what is on screen stays, nothing more goes in', async () => {
    const [ida, berit, clara] = [await member('Ida Raus'), await member('Berit Raus'), await member('Clara Raus')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Raus-Runde')
    await createChat(ida.client).send(group, 'Noch da', newClientId())

    const { chat, live } = launchAs(berit)
    chat.attach(berit.id)
    await live.start(berit.id)
    await chat.open(group)
    await until(() => live.status === 'live', 'the channel')
    const removed = await ida.client.rpc('remove_group_member', { p_conversation: group, p_member: berit.id })
    expect(removed.error).toBeNull()
    await until(() => chat.group?.left === true, 'the removal')
    expect(chat.items.some((i) => i.body === 'Noch da')).toBe(true)
    expect(chat.send('Hallo?')).toBe(false)
  })

  it('leaves: the thread and the head go, the list reads again without it', async () => {
    const [ida, berit, clara] = [await member('Ida Geht'), await member('Berit Geht'), await member('Clara Geht')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Geh-Runde')

    const { chat, inbox } = launchAs(clara)
    await inbox.open(clara.id)
    expect(inbox.conversations.some((c) => c.conversationId === group && c.kind === 'group')).toBe(true)
    await chat.open(group)
    expect(await chat.leaveGroup(group)).toBeNull()
    expect(chat.groupOf(group)).toBeNull()
    await until(() => !inbox.conversations.some((c) => c.conversationId === group), 'the list without the group')
  })

  it('names a member who left on her old lines, and draws a book card from a group member', async () => {
    const [ida, berit, clara] = [await member('Ida Alt'), await member('Berit Alt'), await member('Clara Alt')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Alte Runde')
    await createChat(berit.client).send(group, 'Ich war hier', newClientId())
    const draft = { ...newBookDraft(), book: { title: 'Middlemarch', author: 'George Eliot', source: null, isbn: null, blurb: null }, page: '120', pageCount: '380' }
    expect((await createChat(clara.client).sendBook(group, messageBookPayload(draft, null), 'Das zieht sich.', newClientId())).error).toBeNull()
    expect((await berit.client.rpc('leave_group', { p_conversation: group })).error).toBeNull()

    const { chat } = launchAs(ida)
    await chat.open(group)
    // She is not a member any more, her name is still known: the thread names her line.
    expect(chat.group!.members.some((m) => m.id === berit.id)).toBe(false)
    expect(chat.authorById.get(berit.id)?.name).toBe('Berit Alt')
    expect(chat.items.find((i) => i.body === 'Ich war hier')?.senderId).toBe(berit.id)
    const card = chat.items.find((i) => i.kind === 'book')
    expect(card).toMatchObject({ body: 'Das zieht sich.', book: { title: 'Middlemarch', progressPage: 120 } })
  })

  it('warms a group like a chat: head and thread cached before she opens it', async () => {
    const [ida, berit, clara] = [await member('Ida Warm'), await member('Berit Warm'), await member('Clara Warm')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const group = await makeGroup(ida, [berit, clara], 'Warme Runde')
    await createChat(berit.client).send(group, 'Schon da', newClientId())

    const { chat } = launchAs(ida)
    await chat.warm(group, null, false, 'group')
    expect(chat.status).toBe('idle')
    const opening = chat.open(group)
    expect(chat.status).toBe('ready')
    expect(chat.group?.name).toBe('Warme Runde')
    expect(chat.thread?.messages.some((m) => m.body === 'Schon da')).toBe(true)
    await opening
  })
})
