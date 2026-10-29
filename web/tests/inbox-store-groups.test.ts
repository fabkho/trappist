import { afterEach, describe, expect, it } from 'vitest'
import { createAdmin } from '@/data/admin'
import { createChat, newClientId } from '@/data/chat'
import { createFeed, newBookDraft, newPostId } from '@/data/feed'
import { groupPreview, HIDDEN_BY_ORGA } from '@/data/inbox'
import { safety } from '@/copy/safety'
import { GROUP_UNREAD_CAP } from '@/data/groups'
import { useChatStore } from '@/stores/chat'
import { useInboxStore } from '@/stores/inbox'
import { isMuted, muteUntil } from '@/utils/groupMute'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sleep, sql } from './support/stack'

/**
 * Friends' list with groups (stores/inbox.ts, docs/plans/groups.md, G3): a group is a row beside the 1:1 rows, by its last
 * line; a live line in it is worded „Mira: …“ and counted (to the database's cap), a muted group counts in its row and not
 * in the tab's dot, `group.changed` reads the list again, and a line from somebody the store has not met yet is read, not guessed.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function say(from: Member, conversation: string, text: string) {
  const sent = await createChat(from.client).send(conversation, text, newClientId())
  if (sent.error !== null) throw new Error(`Fixture message failed: ${sent.error}`)
  return sent.data
}

/** Three members, Ida with her two connections, and a group of the three. */
async function trio(tag: string) {
  const [ida, berit, clara] = [await member(`Ida ${tag}`), await member(`Berit ${tag}`), await member(`Clara ${tag}`)]
  const withBerit = await connectMembers(ida, berit)
  await connectMembers(ida, clara)
  const group = await makeGroup(ida, [berit, clara], `${tag}-Runde`)
  return { ida, berit, clara, group, withBerit }
}

describe('a group\'s last line the Orga hid (D7)', () => {
  afterEach(closeApp)

  it('reads „Von der Orga ausgeblendet.“ for the others, her own words for its author, and follows message.hidden', async () => {
    const { ida, berit, clara, group } = await trio('Hide')
    const orga = await member('Orga Liste')
    await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
    const line = await say(berit, group, 'Gleich weg')

    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    await inbox.open(ida.id)
    expect(inbox.conversations[0]).toMatchObject({ lastMessage: { preview: 'Berit: Gleich weg' } })

    expect(await createAdmin(orga.client).hideMessage(line.id)).toEqual({ error: null })
    inbox.applyEvent({ type: 'message.hidden', conversationId: group, messageId: line.id, senderId: berit.id, hidden: true })
    await sleep(600)
    expect(inbox.conversations[0]).toMatchObject({ lastMessage: { preview: HIDDEN_BY_ORGA, mine: false } })

    closeApp()
    launchApp(newDevice(), { backend: berit.client })
    const hers = useInboxStore()
    await hers.open(berit.id)
    expect(hers.conversations[0]).toMatchObject({ lastMessage: { preview: 'Gleich weg', mine: true } })
    expect(clara.id).not.toBe(berit.id)
  })

  it('words the same in the thread and the list', () => {
    expect(HIDDEN_BY_ORGA).toBe(safety.message.hidden)
    const last = { kind: 'text', body: '', mediaKind: null, book: null, at: 't', mine: false, senderId: 'm', senderName: 'Mira', actorId: null, actorName: null, subjectId: null, subjectName: null, hidden: true } as const
    expect(groupPreview({ ...last }, 'me')).toBe(HIDDEN_BY_ORGA)
    expect(groupPreview({ ...last, mine: true, body: 'Meine Worte', hidden: true }, 'me')).toBe('Meine Worte')
  })
})

describe('the list with a group', () => {
  afterEach(closeApp)

  it('lists the group beside the 1:1 rows by its last line, worded with the sender', async () => {
    const { ida, berit, group, withBerit } = await trio('Liste')
    await say(berit, withBerit, 'Nur zu zweit')
    await say(berit, group, 'Und jetzt zu dritt')

    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    await inbox.open(ida.id)
    expect(inbox.conversations.map((c) => c.kind)).toEqual(['group', 'direct', 'direct'].slice(0, inbox.conversations.length))
    expect(inbox.conversations[0]).toMatchObject({ kind: 'group', conversationId: group, name: 'Liste-Runde', unread: 1, lastMessage: { preview: 'Berit: Und jetzt zu dritt', mine: false } })
    expect(inbox.unreadTotal).toBe(2)
  })

  it('puts a live line at the top as „Mira: …“, counts it, and a line of hers is no news', async () => {
    const { ida, berit, clara, group } = await trio('Live')
    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    await inbox.open(ida.id)
    expect(inbox.unreadTotal).toBe(0)

    inbox.applyEvent({ type: 'message.new', message: await say(berit, group, 'Hallo') })
    inbox.applyEvent({ type: 'message.new', message: await say(clara, group, 'Hi zusammen') })
    const row = inbox.conversations.find((c) => c.conversationId === group)!
    expect(row).toMatchObject({ unread: 2, lastMessage: { preview: 'Clara: Hi zusammen', mine: false } })
    expect(inbox.unreadTotal).toBe(2)

    inbox.applyEvent({ type: 'message.new', message: await say(ida, group, 'Willkommen') })
    expect(inbox.conversations[0]).toMatchObject({ unread: 2, lastMessage: { preview: 'Willkommen', mine: true } })
    expect(inbox.unreadTotal).toBe(2)

    // Read on another of her devices: the row and the dot drop.
    inbox.applyEvent({ type: 'message.read', conversationId: group, readerId: ida.id, upTo: '', readAt: '' })
    expect(inbox.conversations.find((c) => c.conversationId === group)!.unread).toBe(0)
    expect(inbox.unreadTotal).toBe(0)
  })

  it('words a system line from its people and moves the group for it, without counting it', async () => {
    const { ida, berit, group } = await trio('Zeile')
    const dora = await member('Dora Zeile')
    await connectMembers(ida, dora)
    launchApp(newDevice(), { backend: berit.client })
    const inbox = useInboxStore()
    await inbox.open(berit.id)

    await ida.client.rpc('add_group_members', { p_conversation: group, p_members: [dora.id] })
    const line = (await createChat(berit.client).messages(group)).data!.messages[0]!
    expect(line).toMatchObject({ kind: 'system', body: 'group_added', actorId: ida.id, subjectId: dora.id })
    // Ida is a name the store knows from the row's faces; Dora is not: the list is read again instead of guessing.
    inbox.applyEvent({ type: 'message.new', message: line })
    await sleep(800)
    const row = inbox.conversations.find((c) => c.conversationId === group)!
    expect(row.lastMessage).toMatchObject({ kind: 'system', preview: 'Ida hat Dora hinzugefügt.' })
    expect(row.unread).toBe(0)
  })

  it('counts a muted group in its row and not in the tab\'s dot, before and after a live line', async () => {
    const { ida, berit, group } = await trio('Stumm')
    await sql(`update public.chat_group_members set muted_until = 'infinity' where conversation_id = $1 and member_id = $2`, [group, ida.id])
    await say(berit, group, 'Vorher')
    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    await inbox.open(ida.id)
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ muted: true, unread: 1 })
    expect(inbox.unreadTotal).toBe(0)
    expect(inbox.hasNews).toBe(false)

    inbox.applyEvent({ type: 'message.new', message: await say(berit, group, 'Nachher') })
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ muted: true, unread: 2 })
    expect(inbox.unreadTotal).toBe(0)
    expect(inbox.hasNews).toBe(false)
  })

  it('mutes from the info sheet: the row\'s mark and the dot follow, sound on brings the count back, the database keeps it', async () => {
    const { ida, berit, group } = await trio('Stummschalten')
    await say(berit, group, 'Eins')
    await say(berit, group, 'Zwei')
    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    const chat = useChatStore()
    await inbox.open(ida.id)
    expect(await chat.loadGroup(group)).toBeNull()
    expect(inbox.unreadTotal).toBe(2)

    expect(await chat.muteGroup(group, muteUntil('hours8'))).toBeNull()
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ muted: true, unread: 2 })
    expect(inbox.unreadTotal).toBe(0)
    expect(inbox.hasNews).toBe(false)
    expect(isMuted(chat.groupOf(group)?.mutedUntil)).toBe(true)
    const [row] = await sql<{ muted_until: string }>(`select muted_until from public.chat_group_members where conversation_id = $1 and member_id = $2`, [group, ida.id])
    expect(new Date(row!.muted_until).getTime()).toBeGreaterThan(Date.now() + 7 * 3_600_000)

    expect(await chat.muteGroup(group, 'infinity')).toBeNull()
    expect(chat.groupOf(group)?.mutedUntil).toBe('infinity')

    expect(await chat.muteGroup(group, null)).toBeNull()
    expect(inbox.conversations.find((c) => c.conversationId === group)).toMatchObject({ muted: false, unread: 2 })
    expect(inbox.unreadTotal).toBe(2)
    expect(chat.groupOf(group)?.mutedUntil).toBeNull()
    await inbox.refreshSummary()
    expect(inbox.unreadTotal).toBe(2)
  })

  it('says why when the database refuses a mute (a time in the past), and changes nothing', async () => {
    const { ida, group } = await trio('Vorbei')
    launchApp(newDevice(), { backend: ida.client })
    const chat = useChatStore()
    await chat.loadGroup(group)
    expect(await chat.muteGroup(group, new Date(Date.now() - 60_000).toISOString())).toBe('Diese Zeit ist schon vorbei.')
    expect(chat.groupOf(group)?.mutedUntil).toBeNull()
  })

  it('keeps the database\'s cap: a row at 100 stays at 100 when another line comes', async () => {
    const { ida, berit, clara, group } = await trio('Kappe')
    // 105 lines of Berit's, written without the triggers: each would fan out to the three members' live topics, and the local
    // Realtime server throttles a burst like that for everybody else's tests. The conversation's last-line time is set by hand.
    await sql(`
      begin;
      set local session_replication_role = replica;
      insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
        select '${group}'::uuid, '${berit.id}'::uuid, 'text', 'Nachricht ' || n, gen_random_uuid(), now() + (n || ' milliseconds')::interval
          from generate_series(1, 105) n;
      update public.conversations set last_message_at = (select max(created_at) from public.messages where conversation_id = '${group}') where id = '${group}';
      commit;
    `)
    launchApp(newDevice(), { backend: ida.client })
    const inbox = useInboxStore()
    await inbox.open(ida.id)
    const row = () => inbox.conversations.find((c) => c.conversationId === group)!
    expect(row().unread).toBe(GROUP_UNREAD_CAP)
    const before = inbox.unreadTotal
    inbox.applyEvent({ type: 'message.new', message: await say(clara, group, 'Noch eine') })
    expect(row().unread).toBe(GROUP_UNREAD_CAP)
    expect(row().lastMessage?.preview).toBe('Clara: Noch eine')
    expect(inbox.unreadTotal).toBeGreaterThanOrEqual(before)
  })

  it('reads the list again for group.changed: a new name is there, a group she was taken out of is gone', async () => {
    const { ida, berit, group } = await trio('Wandel')
    launchApp(newDevice(), { backend: berit.client })
    const inbox = useInboxStore()
    await inbox.open(berit.id)
    expect(inbox.conversations.find((c) => c.conversationId === group)?.name).toBe('Wandel-Runde')

    await ida.client.rpc('rename_group', { p_conversation: group, p_title: 'Neuer Name' })
    inbox.applyEvent({ type: 'group.changed', conversationId: group })
    await sleep(600)
    expect(inbox.conversations.find((c) => c.conversationId === group)?.name).toBe('Neuer Name')

    await ida.client.rpc('remove_group_member', { p_conversation: group, p_member: berit.id })
    inbox.applyEvent({ type: 'group.changed', conversationId: group })
    await sleep(600)
    expect(inbox.conversations.some((c) => c.conversationId === group)).toBe(false)
  })
})

describe('a call\'s group opened while she is in Friends', () => {
  afterEach(closeApp)

  it('shows the invitation on group.invitation, without a resync, and drops it when the author closes the group', async () => {
    const ida = await member('Ida Ruf')
    const berit = await member('Berit Ruf')
    const feed = createFeed(ida.client)
    const post = (await feed.createBook(newPostId(), 'all', '', {
      ...newBookDraft(),
      status: 'buddy',
      book: { title: 'Homo faber', author: 'Max Frisch', source: null, isbn: null, blurb: null },
    })).data!
    await createFeed(berit.client).joinBook(post.id)

    launchApp(newDevice(), { backend: berit.client })
    const inbox = useInboxStore()
    await inbox.open(berit.id)
    expect(inbox.invitations.filter((i) => i.postId === post.id)).toHaveLength(0)

    const group = (await feed.createBuddyGroup(post.id)).data!
    inbox.applyEvent({ type: 'group.invitation', postId: post.id, conversationId: group })
    await sleep(600)
    expect(inbox.invitations.filter((i) => i.postId === post.id)).toHaveLength(1)

    await feed.setBookChat(post.id, false)
    inbox.applyEvent({ type: 'group.invitation', postId: post.id, conversationId: group })
    await sleep(600)
    expect(inbox.invitations.filter((i) => i.postId === post.id)).toHaveLength(0)
  })
})

