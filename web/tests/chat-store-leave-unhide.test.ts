import { afterEach, describe, expect, it } from 'vitest'
import { useChatStore } from '@/stores/chat'
import { useInboxStore } from '@/stores/inbox'
import { useSessionStore } from '@/stores/session'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * F5: the chat store's shared leave path (`leaveGroup`, also used by Friends' bulk delete without a loaded
 * `group_info`) and `open` bringing a hidden 1:1 back into the list (`unhide_conversation`). Mocked backend,
 * no stack: the rules live in the store and the data layer's RPC names are what the database answers.
 */

const ME = '00000000-0000-0000-0000-00000000000a'
const GROUP = '00000000-0000-0000-0000-0000000000a1'
const DIRECT = '00000000-0000-0000-0000-0000000000b1'
const CHAPTER = '00000000-0000-0000-0000-0000000000c1'

type RpcError = { message: string; code?: string }
type RpcAnswer = { data: unknown; error: RpcError | null }
type Handler = (args: Record<string, unknown> | undefined) => RpcAnswer | Promise<RpcAnswer>

type Call = { name: string; args?: Record<string, unknown> }

/** A Supabase client for the RPCs the store and its data layer make, recording every call. */
function mockClient(handlers: Record<string, Handler | RpcAnswer>) {
  const calls: Call[] = []
  const rpc = (name: string, args?: Record<string, unknown>) => {
    calls.push({ name, args })
    const handler = handlers[name]
    const raw = typeof handler === 'function' ? handler(args) : (handler ?? { data: null, error: null })
    const answer = Promise.resolve(raw)
    return Object.assign(answer, { maybeSingle: () => answer, single: () => answer })
  }
  const client = {
    rpc,
    auth: { getSession: async () => ({ data: { session: { user: { id: ME } } } }) },
    storage: {
      from: () => ({
        createSignedUrls: async () => ({ data: [], error: null }),
        createSignedUrl: async () => ({ data: null, error: null }),
      }),
    },
  } as never
  return { client, calls }
}

const emptyInbox: RpcAnswer = {
  data: { conversations: [], incoming: [], outgoing: [], invitations: [], unread_total: 0 },
  error: null,
}

const directRow = (over: Record<string, unknown> = {}) => ({
  kind: 'direct',
  conversation_id: DIRECT,
  member_id: 'm1',
  name: 'Mira Schmidt',
  avatar_path: null,
  updated_at: null,
  is_host: false,
  departed: false,
  last_message_at: '2027-06-01T10:00:00+00:00',
  last_kind: null,
  last_body: null,
  last_at: null,
  last_mine: false,
  unread: 0,
  pinned: false,
  hidden: false,
  ...over,
})

const groupRow = (over: Record<string, unknown> = {}) => ({
  kind: 'group',
  conversation_id: GROUP,
  title: 'Krimi-Runde',
  photo_path: null,
  book_cover: null,
  faces: [],
  member_count: 2,
  last_message_at: '2027-06-01T10:00:00+00:00',
  last_kind: null,
  last_body: null,
  last_at: null,
  last_mine: false,
  last_sender_id: null,
  last_sender_name: null,
  last_actor_id: null,
  last_actor_name: null,
  last_subject_id: null,
  last_subject_name: null,
  unread: 0,
  muted: false,
  pinned: false,
  ...over,
})

const inboxWith = (conversations: unknown[]): RpcAnswer => ({
  data: { conversations, incoming: [], outgoing: [], invitations: [], unread_total: 0 },
  error: null,
})

const directInfo = (id = DIRECT): RpcAnswer => ({
  data: {
    conversation_id: id,
    member_id: 'm1',
    name: 'Mira Schmidt',
    avatar_path: null,
    updated_at: null,
    is_host: false,
  },
  error: null,
})

const groupInfoRow = (id = GROUP) => ({
  conversation_id: id,
  title: 'Krimi-Runde',
  photo_path: null,
  book: null,
  source_post_id: null,
  history: 'all',
  entry_closed: false,
  created_at: '2027-06-01T10:00:00+00:00',
  role: 'member',
  muted_until: null,
  can_manage: false,
  member_count: 2,
  members: [
    { id: ME, name: 'Ich', avatar_path: null, updated_at: '2027-06-01T10:00:00+00:00', role: 'member', joined_at: '2027-06-01T10:00:00+00:00' },
    { id: 'm1', name: 'Mira', avatar_path: null, updated_at: '2027-06-01T10:00:00+00:00', role: 'member', joined_at: '2027-06-01T10:00:00+00:00' },
  ],
  former_members: [],
})

const messageRow = (id: string, conversationId: string, body: string, chapterId: string | null = null) => ({
  id,
  conversation_id: conversationId,
  sender_id: 'm1',
  kind: 'text',
  body,
  client_id: null,
  created_at: '2027-06-01T10:00:00+00:00',
  read_at: null,
  reply_to: null,
  media_kind: null,
  media_path: null,
  media_url: null,
  media_width: null,
  media_height: null,
  media_duration_ms: null,
  media_peaks: null,
  book_title: null,
  book_author: null,
  book_cover: null,
  book_isbn: null,
  book_blurb: null,
  actor_id: null,
  subject_id: null,
  hidden_at: null,
  chapter_id: chapterId,
  spoiler: false,
  buddy_read_id: null,
})

function launch(handlers: Record<string, Handler | RpcAnswer>) {
  const { client, calls } = mockClient(handlers)
  launchApp(newDevice(), { backend: client })
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: ME } as never
  return { chat: useChatStore(), inbox: useInboxStore(), calls }
}

const callsTo = (calls: Call[], name: string) => calls.filter((c) => c.name === name)

describe('leaving a group without its info loaded', () => {
  afterEach(closeApp)

  it('leaves through the database with no group_info cached and reloads Friends', async () => {
    const { chat, calls } = launch({
      inbox: emptyInbox,
      leave_group: { data: null, error: null },
    })
    expect(chat.groupOf(GROUP)).toBeNull()

    expect(await chat.leaveGroup(GROUP)).toBeNull()
    expect(chat.groupOf(GROUP)).toBeNull()
    expect(callsTo(calls, 'leave_group')).toEqual([{ name: 'leave_group', args: { p_conversation: GROUP } }])
    expect(callsTo(calls, 'inbox')).toHaveLength(1)
  })

  it('removes the cached threads of the group and its chapters and forgets its info', async () => {
    let page: unknown[] = [messageRow('msg-1', GROUP, 'Alte Zeile')]
    const { chat, calls } = launch({
      inbox: emptyInbox,
      group_info: { data: groupInfoRow(), error: null },
      conversation_messages: () => ({ data: page, error: null }),
      conversation_reactions: { data: [], error: null },
      leave_group: { data: null, error: null },
    })

    await chat.open(GROUP)
    expect(chat.groupOf(GROUP)).not.toBeNull()
    expect(chat.items.map((i) => i.body)).toEqual(['Alte Zeile'])

    page = [messageRow('msg-2', GROUP, 'Kapitelzeile', CHAPTER)]
    await chat.open(GROUP, CHAPTER)
    expect(chat.thread?.messages).toHaveLength(1)

    expect(await chat.leaveGroup(GROUP)).toBeNull()
    expect(chat.groupOf(GROUP)).toBeNull()
    expect(chat.thread).toBeNull()

    // The group's own thread cache is gone too: opening it again reads an empty page, not the old line.
    page = []
    await chat.open(GROUP)
    expect(chat.items).toEqual([])
    expect(callsTo(calls, 'inbox')).toHaveLength(1)
  })

  it('returns the database refusal and leaves every cache alone', async () => {
    const { chat, calls } = launch({
      inbox: emptyInbox,
      group_info: { data: groupInfoRow(), error: null },
      conversation_messages: { data: [messageRow('msg-1', GROUP, 'Noch da')], error: null },
      conversation_reactions: { data: [], error: null },
      leave_group: { data: null, error: { message: 'ERROR: group_unavailable' } },
    })

    await chat.open(GROUP)
    expect(chat.groupOf(GROUP)).not.toBeNull()

    expect(await chat.leaveGroup(GROUP)).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(chat.groupOf(GROUP)).not.toBeNull()
    expect(chat.thread?.messages).toHaveLength(1)
    expect(callsTo(calls, 'inbox')).toHaveLength(0)
  })

  it('still leaves a group whose info the info sheet loaded', async () => {
    const { chat } = launch({
      inbox: emptyInbox,
      group_info: { data: groupInfoRow(), error: null },
      conversation_messages: { data: [], error: null },
      conversation_reactions: { data: [], error: null },
      leave_group: { data: null, error: null },
    })

    await chat.open(GROUP)
    expect(chat.groupOf(GROUP)).not.toBeNull()
    expect(await chat.leaveGroup(GROUP)).toBeNull()
    expect(chat.groupOf(GROUP)).toBeNull()
  })
})

describe('opening a 1:1 that was hidden', () => {
  afterEach(closeApp)

  const openHandlers = (unhide: RpcAnswer) => ({
    conversation_info: directInfo(),
    conversation_messages: { data: [], error: null },
    conversation_reactions: { data: [], error: null },
    unhide_conversation: unhide,
  })

  it('unhides a hidden direct row once on open', async () => {
    const { chat, inbox, calls } = launch({
      ...openHandlers({ data: null, error: null }),
      inbox: inboxWith([directRow({ hidden: true })]),
    })
    await inbox.load()
    expect(inbox.conversations.find((c) => c.conversationId === DIRECT)).toMatchObject({ kind: 'direct', hidden: true })

    await chat.open(DIRECT)
    expect(chat.status).toBe('ready')
    expect(callsTo(calls, 'unhide_conversation')).toEqual([
      { name: 'unhide_conversation', args: { p_conversation: DIRECT } },
    ])
  })

  it('does not unhide a visible direct row', async () => {
    const { chat, inbox, calls } = launch({
      ...openHandlers({ data: null, error: null }),
      inbox: inboxWith([directRow({ hidden: false })]),
    })
    await inbox.load()

    await chat.open(DIRECT)
    expect(chat.status).toBe('ready')
    expect(callsTo(calls, 'unhide_conversation')).toHaveLength(0)
  })

  it('does not unhide a group', async () => {
    const { chat, inbox, calls } = launch({
      conversation_info: { data: null, error: { message: 'ERROR: message_conversation_unavailable', code: 'P0002' } },
      group_info: { data: groupInfoRow(), error: null },
      conversation_messages: { data: [], error: null },
      conversation_reactions: { data: [], error: null },
      unhide_conversation: { data: null, error: null },
      inbox: inboxWith([groupRow()]),
    })
    await inbox.load()

    await chat.open(GROUP)
    expect(chat.status).toBe('ready')
    expect(chat.groupOf(GROUP)).not.toBeNull()
    expect(callsTo(calls, 'unhide_conversation')).toHaveLength(0)
  })

  it('unhides on a cold start when the inbox row is not loaded yet', async () => {
    const { chat, calls } = launch(openHandlers({ data: null, error: null }))

    await chat.open(DIRECT)
    expect(chat.status).toBe('ready')
    expect(callsTo(calls, 'unhide_conversation')).toHaveLength(1)
  })

  it('still opens the chat when unhide fails', async () => {
    const { chat, inbox, calls } = launch({
      ...openHandlers({ data: null, error: { message: 'ERROR: not_signed_in' } }),
      inbox: inboxWith([directRow({ hidden: true })]),
    })
    await inbox.load()

    await chat.open(DIRECT)
    expect(chat.status).toBe('ready')
    expect(chat.direct?.conversationId).toBe(DIRECT)
    expect(callsTo(calls, 'unhide_conversation')).toHaveLength(1)
  })
})
