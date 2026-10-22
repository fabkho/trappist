import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createChat, newClientId } from '@/data/chat'
import { createConnections } from '@/data/connections'
import {
  COLD_START_RESYNC_MS,
  memberTopic,
  subscribeToMember,
  toRealtimeEvent,
  type ChannelStatus,
  type MemberChannel,
  type RealtimeEvent,
} from '@/data/realtime'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers } from './support/conversation'
import { sleep } from './support/stack'

/**
 * The member's private channel through the real Realtime server (#15, #16):
 * a message one member sends arrives on the other's channel within seconds,
 * reads and connection changes too, and nobody can join somebody else's
 * channel. What each event contains is proven in supabase/tests/realtime_test.sql.
 */

/** Collects a channel's events, and waits for one that matches. */
function listen(member: Member) {
  const events: RealtimeEvent[] = []
  const statuses: ChannelStatus[] = []
  let resyncs = 0
  const channel = subscribeToMember(member.client, member.id, {
    onEvent: (event) => events.push(event),
    onStatus: (status) => statuses.push(status),
    onResync: () => {
      resyncs += 1
    },
  })
  return {
    channel,
    events,
    statuses,
    resyncs: () => resyncs,
    async next<T extends RealtimeEvent>(match: (e: RealtimeEvent) => e is T, timeoutMs = 5_000): Promise<T> {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const found = events.find(match)
        if (found) return found
        await sleep(50)
      }
      throw new Error(`No matching event within ${timeoutMs}ms; got ${JSON.stringify(events)}`)
    },
  }
}

/**
 * A Realtime server that has been idle starts streaming the database's
 * broadcasts a moment after the first join (it opens its replication slot
 * then); what is written in that moment is only in the tables, which is what
 * the cold-start `onResync` is for. Timed assertions start once it streams.
 */
async function warmUp(listener: ReturnType<typeof listen>, sender: Member, conversation: string) {
  for (let i = 0; i < 10; i++) {
    const clientId = newClientId()
    await createChat(sender.client).send(conversation, 'Aufwärmen', clientId)
    try {
      await listener.next(
        (e): e is Extract<RealtimeEvent, { type: 'message.new' }> =>
          e.type === 'message.new' && e.message.clientId === clientId,
        1_500,
      )
      return
    } catch {
      // Not streaming yet: try again.
    }
  }
  throw new Error('Realtime never started streaming')
}

const open: MemberChannel[] = []
afterEach(async () => {
  while (open.length) await open.pop()!.unsubscribe()
})

describe('the member channel', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Live')
    berit = await signUpMember('Berit Live')
    carla = await signUpMember('Carla Live')
    for (const m of [ida, berit, carla]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('brings Berit the message Ida sends, within seconds', async () => {
    const hers = listen(berit)
    open.push(hers.channel)
    expect(await hers.channel.ready).toBe(true)
    expect(hers.channel.status()).toBe('live')
    await warmUp(hers, ida, conversation)

    const clientId = newClientId()
    const started = Date.now()
    const sent = await createChat(ida.client).send(conversation, 'Bist du da?', clientId)
    const arrived = await hers.next((e): e is Extract<RealtimeEvent, { type: 'message.new' }> =>
      e.type === 'message.new' && e.message.clientId === clientId,
    )
    expect(Date.now() - started).toBeLessThan(5_000)
    expect(arrived.message).toEqual(sent.data)
  })

  it('tells Ida when Berit has read her messages', async () => {
    const mine = listen(ida)
    open.push(mine.channel)
    expect(await mine.channel.ready).toBe(true)

    const sent = await createChat(ida.client).send(conversation, 'Gelesen?', newClientId())
    await createChat(berit.client).markRead(conversation)
    const read = await mine.next((e): e is Extract<RealtimeEvent, { type: 'message.read' }> =>
      e.type === 'message.read' && e.conversationId === conversation,
    )
    expect(read).toMatchObject({ readerId: berit.id, upTo: sent.data!.createdAt })
  })

  it('brings Ida the reaction Berit puts on her message, and its taking back', async () => {
    const mine = listen(ida)
    open.push(mine.channel)
    expect(await mine.channel.ready).toBe(true)
    await warmUp(mine, berit, conversation)

    const sent = await createChat(ida.client).send(conversation, 'Und, wie fandest du es?', newClientId())
    await createChat(berit.client).react(sent.data!.id, berit.id, '🔥')
    const put = await mine.next((e): e is Extract<RealtimeEvent, { type: 'message.reaction' }> =>
      e.type === 'message.reaction' && e.messageId === sent.data!.id,
    )
    expect(put).toEqual({ type: 'message.reaction', conversationId: conversation, messageId: sent.data!.id, accountId: berit.id, emoji: '🔥' })
    await createChat(berit.client).react(sent.data!.id, berit.id, null)
    const back = await mine.next((e): e is Extract<RealtimeEvent, { type: 'message.reaction' }> =>
      e.type === 'message.reaction' && e.messageId === sent.data!.id && e.emoji === null,
    )
    expect(back.accountId).toBe(berit.id)
  })

  it('tells Carla she has been asked, and both of them when she accepts', async () => {
    const hers = listen(carla)
    const mine = listen(ida)
    open.push(hers.channel, mine.channel)
    expect(await hers.channel.ready).toBe(true)
    expect(await mine.channel.ready).toBe(true)

    const asked = await createConnections(ida.client).request(carla.id)
    await hers.next((e): e is Extract<RealtimeEvent, { type: 'inbox.changed' }> =>
      e.type === 'inbox.changed' && e.memberId === ida.id && e.state === 'incoming',
    )
    await createConnections(carla.client).respond(asked.data!.id!, true)
    await mine.next((e): e is Extract<RealtimeEvent, { type: 'inbox.changed' }> =>
      e.type === 'inbox.changed' && e.memberId === carla.id && e.state === 'connected',
    )
    // The system line of their new conversation comes along.
    await mine.next((e): e is Extract<RealtimeEvent, { type: 'message.new' }> =>
      e.type === 'message.new' && e.message.kind === 'system',
    )
  })

  it('refuses anybody who joins another member’s channel', async () => {
    const statuses: ChannelStatus[] = []
    const intruder = subscribeToMember(carla.client, berit.id, {
      onEvent: () => {
        throw new Error('no event may reach her')
      },
      onStatus: (s) => statuses.push(s),
    })
    open.push(intruder)
    expect(await intruder.ready).toBe(false)
    expect(intruder.status()).toBe('refused')

    // And while she tries, Berit's messages do not reach her.
    await createChat(ida.client).send(conversation, 'Nur für Berit', newClientId())
    await sleep(1_000)
    expect(statuses).toEqual(['refused'])
  })

  it('reads what it missed after a dropped connection', async () => {
    const hers = listen(berit)
    open.push(hers.channel)
    expect(await hers.channel.ready).toBe(true)
    // Once after the first join, for a server that was idle.
    expect(hers.resyncs()).toBe(0)
    await sleep(COLD_START_RESYNC_MS + 300)
    expect(hers.resyncs()).toBe(1)

    berit.client.realtime.disconnect()
    await sleep(500)
    berit.client.realtime.connect()
    const deadline = Date.now() + 15_000
    while (hers.resyncs() === 1 && Date.now() < deadline) await sleep(100)
    expect(hers.resyncs()).toBe(2)
    expect(hers.statuses).toContain('reconnecting')
    expect(hers.channel.status()).toBe('live')
  })

  it('stops on unsubscribe', async () => {
    const hers = listen(berit)
    expect(await hers.channel.ready).toBe(true)
    await hers.channel.unsubscribe()
    expect(hers.channel.status()).toBe('closed')
    const before = hers.events.length
    await createChat(ida.client).send(conversation, 'Nach dem Abmelden', newClientId())
    await sleep(1_000)
    expect(hers.events.length).toBe(before)
  })
})

describe('reading a broadcast', () => {
  it('turns each payload into a typed event and ignores the rest', () => {
    expect(memberTopic('abc')).toBe('member:abc')
    expect(
      toRealtimeEvent('message.read', { conversation_id: 'c', reader_id: 'r', up_to: 't', read_at: 'u', id: 'x' }),
    ).toEqual({ type: 'message.read', conversationId: 'c', readerId: 'r', upTo: 't', readAt: 'u' })
    expect(toRealtimeEvent('message.hidden', { conversation_id: 'c', message_id: 'm', sender_id: 's', hidden: true })).toEqual({
      type: 'message.hidden',
      conversationId: 'c',
      messageId: 'm',
      senderId: 's',
      hidden: true,
    })
    expect(toRealtimeEvent('message.hidden', { conversation_id: 'c', message_id: 'm' })).toBeNull()
    expect(toRealtimeEvent('inbox.changed', { member_id: 'm', state: 'incoming', id: 'x' })).toEqual({
      type: 'inbox.changed',
      memberId: 'm',
      state: 'incoming',
    })
    expect(
      toRealtimeEvent('message.reaction', { conversation_id: 'c', message_id: 'm', account_id: 'a', emoji: '📚', created_at: 't' }),
    ).toEqual({ type: 'message.reaction', conversationId: 'c', messageId: 'm', accountId: 'a', emoji: '📚' })
    expect(toRealtimeEvent('message.reaction', { conversation_id: 'c', message_id: 'm', account_id: 'a', emoji: null })).toMatchObject({
      emoji: null,
    })
    expect(toRealtimeEvent('message.reaction', { conversation_id: 'c', message_id: 'm', account_id: 'a', emoji: '👍' })).toBeNull()
    expect(toRealtimeEvent('something.else', {})).toBeNull()
    expect(toRealtimeEvent('message.new', null)).toBeNull()
  })
})
