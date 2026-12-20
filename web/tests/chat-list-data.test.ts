import { describe, expect, it } from 'vitest'
import { createChatList } from '@/data/chatList'
import { translateChatError } from '@/data/chat'
import { GROUP_ERROR_KEYS } from '@/data/groupErrors'
import { createInbox } from '@/data/inbox'
import { toRealtimeEvent } from '@/data/realtime'

const ME = '00000000-0000-0000-0000-00000000000a'

describe('inbox() with the conversation-state fields (D2, D3, D4)', () => {
  const directRow = (over: Record<string, unknown> = {}) => ({
    kind: 'direct',
    conversation_id: 'c1',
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
    ...over,
  })

  const groupRow = (over: Record<string, unknown> = {}) => ({
    kind: 'group',
    conversation_id: 'g1',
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
    ...over,
  })

  const client = (conversations: unknown[]) =>
    ({
      rpc: async (name: string) => {
        if (name !== 'inbox') throw new Error(`unexpected rpc ${name}`)
        return {
          data: { conversations, incoming: [], outgoing: [], unread_total: 0 },
          error: null,
        }
      },
      auth: { getSession: async () => ({ data: { session: { user: { id: ME } } } }) },
      storage: {
        from: () => {
          throw new Error('no signed URLs expected for rows without pictures')
        },
      },
    }) as never

  it('maps pinned and hidden on a 1:1, and pinned and visibility on a group', async () => {
    const inbox = await createInbox(
      client([
        directRow({ pinned: true, hidden: true }),
        groupRow({ pinned: true, visibility: 'public' }),
      ]),
    ).inbox()
    expect(inbox.error).toBeNull()
    expect(inbox.data!.conversations).toMatchObject([
      { kind: 'direct', conversationId: 'c1', name: 'Mira Schmidt', unread: 0, pinned: true, hidden: true },
      { kind: 'group', conversationId: 'g1', name: 'Krimi-Runde', unread: 0, muted: false, pinned: true, visibility: 'public' },
    ])
  })

  it('defaults omitted fields to unpinned, visible, private and reads only "public" as public', async () => {
    const inbox = await createInbox(
      client([
        directRow(),
        groupRow({ conversation_id: 'g2' }),
        groupRow({ conversation_id: 'g3', visibility: 'top-secret' }),
        groupRow({ conversation_id: 'g4', visibility: 'private' }),
      ]),
    ).inbox()
    expect(inbox.error).toBeNull()
    const rows = inbox.data!.conversations
    expect(rows[0]).toMatchObject({ pinned: false, hidden: false })
    expect(rows.slice(1)).toMatchObject([
      { conversationId: 'g2', pinned: false, visibility: 'private' },
      { conversationId: 'g3', pinned: false, visibility: 'private' },
      { conversationId: 'g4', pinned: false, visibility: 'private' },
    ])
  })
})

describe('the chat-list actions (D2)', () => {
  type Call = { name: string; args: Record<string, unknown> }

  const recorder = (error: { message: string } | null = null) => {
    const calls: Call[] = []
    const client = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args })
        return { data: null, error }
      },
    } as never
    return { client, calls }
  }

  it('calls set_conversation_pin with the conversation and the boolean', async () => {
    const { client, calls } = recorder()
    const list = createChatList(client)
    expect(await list.setConversationPin('c1', true)).toEqual({ data: null, error: null })
    expect(await list.setConversationPin('c1', false)).toEqual({ data: null, error: null })
    expect(calls).toEqual([
      { name: 'set_conversation_pin', args: { p_conversation: 'c1', p_pinned: true } },
      { name: 'set_conversation_pin', args: { p_conversation: 'c1', p_pinned: false } },
    ])
    expect(Object.keys(calls[0]!.args).sort()).toEqual(['p_conversation', 'p_pinned'])
  })

  it('calls hide_conversation and unhide_conversation with only the conversation', async () => {
    const { client, calls } = recorder()
    const list = createChatList(client)
    expect(await list.hideConversation('c1')).toEqual({ data: null, error: null })
    expect(await list.unhideConversation('c1')).toEqual({ data: null, error: null })
    expect(calls).toEqual([
      { name: 'hide_conversation', args: { p_conversation: 'c1' } },
      { name: 'unhide_conversation', args: { p_conversation: 'c1' } },
    ])
    for (const call of calls) expect(Object.keys(call.args)).toEqual(['p_conversation'])
  })

  it.each([
    ['setConversationPin', 'set_conversation_pin', 'message_conversation_unavailable', 'Dieses Gespräch ist gerade nicht verfügbar.'],
    ['setConversationPin', 'set_conversation_pin', 'group_unavailable', 'Diese Gruppe gibt es nicht mehr.'],
    ['setConversationPin', 'set_conversation_pin', 'group_member_hidden', 'Dieses Mitglied kannst du gerade nicht hinzufügen.'],
    ['hideConversation', 'hide_conversation', 'group_leave_required', 'Eine Gruppe kannst du nicht ausblenden. Verlass sie stattdessen.'],
    ['hideConversation', 'hide_conversation', 'group_unavailable', 'Diese Gruppe gibt es nicht mehr.'],
    ['hideConversation', 'hide_conversation', 'message_conversation_unavailable', 'Dieses Gespräch ist gerade nicht verfügbar.'],
    ['unhideConversation', 'unhide_conversation', 'not_signed_in', 'Bitte melde dich noch einmal an.'],
    ['unhideConversation', 'unhide_conversation', 'group_member_hidden', 'Dieses Mitglied kannst du gerade nicht hinzufügen.'],
  ] as const)('translates %s refusals (%s → %s)', async (method, rpcName, key, sentence) => {
    const { client, calls } = recorder({ message: `ERROR: ${key}` })
    const list = createChatList(client)
    const answer =
      method === 'setConversationPin'
        ? await list.setConversationPin('c1', true)
        : method === 'hideConversation'
          ? await list.hideConversation('c1')
          : await list.unhideConversation('c1')
    expect(answer).toEqual({ data: null, error: sentence })
    expect(calls.map((c) => c.name)).toEqual([rpcName])
  })
})

describe('the conversation.state live event (D2)', () => {
  it('parses a valid payload, ignoring extras', () => {
    expect(
      toRealtimeEvent('conversation.state', { conversation_id: 'c1', pinned: true, hidden: false, id: 'x' }),
    ).toEqual({ type: 'conversation.state', conversationId: 'c1', pinned: true, hidden: false })
    expect(
      toRealtimeEvent('conversation.state', { conversation_id: 'c1', pinned: false, hidden: true }),
    ).toEqual({ type: 'conversation.state', conversationId: 'c1', pinned: false, hidden: true })
  })

  it.each([
    ['missing pinned', { conversation_id: 'c1', hidden: false }],
    ['missing hidden', { conversation_id: 'c1', pinned: true }],
    ['missing conversation', { pinned: true, hidden: false }],
    ['pinned not boolean', { conversation_id: 'c1', pinned: 'yes', hidden: false }],
    ['hidden not boolean', { conversation_id: 'c1', pinned: true, hidden: 1 }],
    ['conversation not string', { conversation_id: 42, pinned: true, hidden: false }],
    ['null payload', null],
  ])('ignores a malformed payload (%s)', (_name, payload) => {
    expect(toRealtimeEvent('conversation.state', payload)).toBeNull()
  })

  it('leaves the other events as they were', () => {
    expect(toRealtimeEvent('group.changed', { conversation_id: 'g1' })).toEqual({
      type: 'group.changed',
      conversationId: 'g1',
    })
    expect(
      toRealtimeEvent('message.read', { conversation_id: 'c', reader_id: 'r', up_to: 't', read_at: 'u' }),
    ).toEqual({ type: 'message.read', conversationId: 'c', readerId: 'r', upTo: 't', readAt: 'u' })
    expect(toRealtimeEvent('something.else', { conversation_id: 'c1', pinned: true, hidden: false })).toBeNull()
  })
})

describe('the new and reworded error sentences', () => {
  const cases: Array<[string, string]> = [
    ['group_not_connected', 'Dieses Mitglied kannst du gerade nicht hinzufügen.'],
    ['group_leave_required', 'Eine Gruppe kannst du nicht ausblenden. Verlass sie stattdessen.'],
    ['group_removed', 'Du bist nicht mehr in dieser Gruppe. Ein Admin muss dich erneut hinzufügen.'],
    ['community_not_allowed', 'Das ist in einer Community nicht möglich.'],
    ['group_description_invalid', 'Gib eine Beschreibung mit 1 bis 200 Zeichen an.'],
    ['group_client_id_conflict', 'Das hat nicht geklappt. Bitte versuch es noch einmal.'],
  ]

  it.each(cases)('%s reads in German', (key, sentence) => {
    expect(translateChatError(key)).toBe(sentence)
    expect(translateChatError(`ERROR: ${key}`)).toBe(sentence)
  })

  it('group_not_connected no longer claims a connection is required', () => {
    expect(translateChatError('group_not_connected')).not.toContain('verbunden')
  })

  it('keeps a sentence for every group key', () => {
    for (const key of [...GROUP_ERROR_KEYS, ...cases.map(([k]) => k)]) {
      expect(translateChatError(key)).not.toBe('')
    }
  })
})
