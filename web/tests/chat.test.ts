import { beforeAll, describe, expect, it } from 'vitest'
import { createChat, newClientId, translateChatError } from '@/data/chat'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers } from './support/conversation'
import { sql } from './support/stack'

/**
 * One conversation through the data layer the chat screen uses (#16, #17):
 * pages, sending (once per client_id, whatever the retries), reading, the
 * limit, and sharing a number into one conversation only. Every path is
 * covered in full by supabase/tests/messages_test.sql and phones_test.sql;
 * here they are walked once from the client.
 */

const sentence = (key: string) => translateChatError(key)

describe('a conversation', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    carla = await signUpMember('Carla Clever')
    for (const m of [ida, berit, carla]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('opens with the system line, and a text arrives once however often it is sent', async () => {
    const mine = createChat(ida.client)
    const first = await mine.messages(conversation)
    expect(first.data).toEqual({
      messages: [expect.objectContaining({ kind: 'system', body: 'connected', senderId: null, clientId: null })],
      hasMore: false,
    })

    const clientId = newClientId()
    const sent = await mine.send(conversation, '  Hallo Berit!  ', clientId)
    expect(sent.error).toBeNull()
    expect(sent.data).toMatchObject({
      conversationId: conversation,
      senderId: ida.id,
      kind: 'text',
      body: 'Hallo Berit!',
      clientId,
      readAt: null,
    })
    // The answer got lost and the device tries again: the same message.
    const again = await mine.send(conversation, 'Hallo Berit!', clientId)
    expect(again.data?.id).toBe(sent.data!.id)
    const [{ n }] = await sql<{ n: number }>(
      'select count(*)::int as n from public.messages where client_id = $1',
      [clientId],
    )
    expect(n).toBe(1)

    const hers = await createChat(berit.client).messages(conversation)
    expect(hers.data!.messages.map((m) => m.body)).toEqual(['Hallo Berit!', 'connected'])
  })

  it('says why a text is refused', async () => {
    const mine = createChat(ida.client)
    expect(await mine.send(conversation, '   ', newClientId())).toEqual({
      data: null,
      error: sentence('message_empty'),
    })
    expect(await mine.send(conversation, 'x'.repeat(2001), newClientId())).toEqual({
      data: null,
      error: sentence('message_too_long'),
    })
    expect((await mine.send(conversation, 'x'.repeat(2000), newClientId())).data?.body).toHaveLength(2000)
  })

  it('is closed to a third member', async () => {
    const third = createChat(carla.client)
    const unavailable = sentence('message_conversation_unavailable')
    expect(await third.send(conversation, 'Hallo?', newClientId())).toEqual({ data: null, error: unavailable })
    expect(await third.messages(conversation)).toEqual({ data: null, error: unavailable })
    expect(await third.markRead(conversation)).toEqual({ data: null, error: unavailable })
    expect(await third.info(conversation)).toEqual({ data: null, error: unavailable })
    const direct = await carla.client.from('messages').select('id').eq('conversation_id', conversation)
    expect(direct.data ?? []).toEqual([])
    expect(await third.messages('not-an-id')).toEqual({ data: null, error: unavailable })
  })

  it('cannot be written around the functions', async () => {
    const insert = await ida.client
      .from('messages')
      .insert({ conversation_id: conversation, sender_id: ida.id, body: 'direkt', client_id: newClientId() })
    expect(insert.error?.code).toBe('42501')
    const update = await berit.client.from('messages').update({ read_at: new Date().toISOString() }).eq('conversation_id', conversation)
    expect(update.error?.code).toBe('42501')
  })

  it('marks only the other member’s messages read', async () => {
    const hers = createChat(berit.client)
    await hers.send(conversation, 'Hallo Ida', newClientId())
    const before = await createChat(ida.client).messages(conversation)
    const unreadFromBerit = before.data!.messages.filter((m) => m.senderId === berit.id && !m.readAt).length

    expect(await createChat(ida.client).markRead(conversation)).toEqual({ data: unreadFromBerit, error: null })
    const after = (await hers.messages(conversation)).data!.messages
    expect(after.filter((m) => m.senderId === berit.id).every((m) => m.readAt)).toBe(true)
    expect(after.filter((m) => m.senderId === ida.id).every((m) => m.readAt === null)).toBe(true)
    expect(await createChat(ida.client).markRead(conversation)).toEqual({ data: 0, error: null })
  })

  it('pages back fifty at a time, and catches up on what came since', async () => {
    // Older history, written where the database keeps it.
    await sql(
      `insert into public.messages (conversation_id, sender_id, body, client_id, created_at)
       select $1, $2, 'Alt ' || n, gen_random_uuid(), now() - interval '2 days' + n * interval '1 minute'
         from generate_series(1, 60) as n`,
      [conversation, berit.id],
    )
    const chat = createChat(ida.client)
    const first = (await chat.messages(conversation)).data!
    expect(first.messages).toHaveLength(50)
    expect(first.hasMore).toBe(true)
    const times = first.messages.map((m) => m.createdAt)
    expect([...times].sort().reverse()).toEqual(times)

    let oldest = first.messages.at(-1)!.createdAt
    let total = first.messages.length
    for (;;) {
      const page = (await chat.messages(conversation, { before: oldest })).data!
      total += page.messages.length
      if (!page.hasMore) {
        expect(page.messages.at(-1)!.body).toBe('Alt 1')
        break
      }
      oldest = page.messages.at(-1)!.createdAt
    }
    const [{ n }] = await sql<{ n: number }>(
      'select count(*)::int as n from public.messages where conversation_id = $1',
      [conversation],
    )
    expect(total).toBe(n)

    const newest = first.messages[0]
    const later = await createChat(berit.client).send(conversation, 'Noch da?', newClientId())
    const since = await chat.messagesSince(conversation, newest.createdAt)
    expect(since.data!.map((m) => m.id)).toEqual([later.data!.id])
  })

  it('stops at thirty messages a minute', async () => {
    const dora = await signUpMember('Dora Dichterin')
    await completeMember(dora)
    const quiet = await connectMembers(dora, carla)
    await sql(
      `insert into public.messages (conversation_id, sender_id, body, client_id)
       select $1, $2, 'Schnell ' || n, gen_random_uuid() from generate_series(1, 30) as n`,
      [quiet, dora.id],
    )
    const refused = await createChat(dora.client).send(quiet, 'Noch eine', newClientId())
    expect(refused).toEqual({ data: null, error: sentence('message_rate_limited') })
    expect((await createChat(carla.client).send(quiet, 'Ich darf', newClientId())).error).toBeNull()
  })

  it('knows who it is with', async () => {
    expect(await createChat(ida.client).info(conversation)).toEqual({
      data: { kind: 'direct', conversationId: conversation, memberId: berit.id, name: 'Berit Beispiel', avatarUrl: null, departed: false, isHost: false },
      error: null,
    })
  })
})

describe('sharing a phone number', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let withBerit: string
  let withCarla: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Telefon')
    berit = await signUpMember('Berit Telefon')
    carla = await signUpMember('Carla Telefon')
    for (const m of [ida, berit, carla]) await completeMember(m)
    withBerit = await connectMembers(ida, berit)
    withCarla = await connectMembers(ida, carla)
  })

  it('stores her number privately, as +49…', async () => {
    const chat = createChat(ida.client)
    expect(await chat.getOwnPhone()).toEqual({ data: null, error: null })
    expect(await chat.setPhone('0151 2345 6789')).toEqual({ data: '+4915123456789', error: null })
    expect(await chat.getOwnPhone()).toEqual({ data: '+4915123456789', error: null })
    expect(await chat.setPhone('12')).toEqual({ data: null, error: sentence('phone_invalid') })
    expect(await createChat(berit.client).getOwnPhone()).toEqual({ data: null, error: null })

    const table = await ida.client.from('member_phones').select('*')
    expect(table.error?.code).toBe('42501')
    const profile = await berit.client.rpc('member_profile', { p_id: ida.id })
    expect(JSON.stringify(profile.data)).not.toContain('15123456789')
    const map = await berit.client.rpc('map_members')
    expect(JSON.stringify(map.data)).not.toContain('15123456789')
  })

  it('shares it into one conversation, as it is at that moment', async () => {
    const chat = createChat(ida.client)
    await chat.setPhone('0151 2345 6789')
    const clientId = newClientId()
    const shared = await chat.sharePhone(withBerit, clientId)
    expect(shared.data).toMatchObject({ kind: 'phone_share', body: '+4915123456789', senderId: ida.id, clientId })
    expect((await chat.sharePhone(withBerit, clientId)).data?.id).toBe(shared.data!.id)

    const seen = (await createChat(berit.client).messages(withBerit)).data!.messages
    expect(seen[0]).toMatchObject({ kind: 'phone_share', body: '+4915123456789' })
    const elsewhere = (await createChat(carla.client).messages(withCarla)).data!.messages
    expect(elsewhere.some((m) => m.kind === 'phone_share')).toBe(false)

    await chat.setPhone('030 1234567')
    expect((await createChat(berit.client).messages(withBerit)).data!.messages[0].body).toBe('+4915123456789')
  })

  it('asks for the number first when there is none', async () => {
    expect(await createChat(berit.client).sharePhone(withBerit, newClientId())).toEqual({
      data: null,
      error: sentence('phone_missing'),
    })
    await createChat(carla.client).setPhone('0170 1234567')
    expect(await createChat(carla.client).sharePhone(withBerit, newClientId())).toEqual({
      data: null,
      error: sentence('message_conversation_unavailable'),
    })
    expect(await createChat(ida.client).setPhone(null)).toEqual({ data: null, error: null })
    expect(await createChat(ida.client).sharePhone(withBerit, newClientId())).toEqual({
      data: null,
      error: sentence('phone_missing'),
    })
  })
})

describe('reactions', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let conversation: string
  let message: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Reagiert')
    berit = await signUpMember('Berit Reagiert')
    carla = await signUpMember('Carla Reagiert')
    for (const m of [ida, berit, carla]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
    message = (await createChat(ida.client).send(conversation, 'Middlemarch!', newClientId())).data!.id
  })

  it('puts one of six on a message, replaces it, and takes it back', async () => {
    const hers = createChat(berit.client)
    expect((await hers.react(message, berit.id, '📚')).error).toBeNull()
    expect((await hers.react(message, berit.id, '❤️')).error).toBeNull()
    expect((await createChat(ida.client).react(message, ida.id, '❤️')).error).toBeNull()
    // Both read both; one row each.
    for (const m of [ida, berit]) {
      const seen = await createChat(m.client).reactions(conversation)
      expect(seen.data).toEqual(
        expect.arrayContaining([
          { messageId: message, accountId: berit.id, emoji: '❤️' },
          { messageId: message, accountId: ida.id, emoji: '❤️' },
        ]),
      )
      expect(seen.data).toHaveLength(2)
    }
    expect((await hers.react(message, berit.id, null)).error).toBeNull()
    expect((await hers.reactions(conversation)).data).toEqual([{ messageId: message, accountId: ida.id, emoji: '❤️' }])
  })

  it('is closed to a third member, and to anybody in her name', async () => {
    const stranger = createChat(carla.client)
    // `conversation_reactions` refuses a stranger (the table read used to answer with nothing).
    expect((await stranger.reactions(conversation)).error).not.toBeNull()
    expect((await stranger.react(message, carla.id, '🔥')).error).not.toBeNull()
    expect((await createChat(berit.client).react(message, ida.id, '😢')).error).not.toBeNull()
  })
})

// ------------------------------------------------------------------ the answer

describe('answering one message', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let conversation: string
  let elsewhere: string
  let hers: string
  let mine: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Antwortet')
    berit = await signUpMember('Berit Antwortet')
    carla = await signUpMember('Carla Antwortet')
    for (const m of [ida, berit, carla]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
    elsewhere = await connectMembers(berit, carla)
    const chat = createChat(berit.client)
    hers = (await chat.send(conversation, 'Liest du mit?', newClientId())).data!.id
    mine = (await createChat(ida.client).send(conversation, 'Ich freue mich schon!', newClientId())).data!.id
  })

  it('carries the message it answers, on both sides of the wire', async () => {
    const chat = createChat(berit.client)
    const answer = await chat.send(conversation, 'Super, dann bis Freitag!', newClientId(), mine)
    expect(answer.error).toBeNull()
    expect(answer.data).toMatchObject({ body: 'Super, dann bis Freitag!', replyTo: mine })
    // What Ida reads is the same row, with the quote on it.
    const seen = await createChat(ida.client).messages(conversation)
    expect(seen.data!.messages.find((m) => m.body.startsWith('Super'))?.replyTo).toBe(mine)
    // And a message that answers nothing says so.
    expect(seen.data!.messages.find((m) => m.id === hers)?.replyTo).toBeNull()
  })

  it('is the same message again when its answer is lost', async () => {
    const clientId = newClientId()
    const chat = createChat(ida.client)
    const first = await chat.send(conversation, 'Ja!', clientId, hers)
    const again = await chat.send(conversation, 'Ja!', clientId, hers)
    expect(again.data?.id).toBe(first.data!.id)
    expect(again.data?.replyTo).toBe(hers)
  })

  it('refuses a message of another conversation, in German', async () => {
    const foreign = (await createChat(berit.client).send(elsewhere, 'Hallo Carla', newClientId())).data!.id
    const refused = await createChat(ida.client).send(conversation, 'Fremd', newClientId(), foreign)
    expect(refused.error).toBe(sentence('message_reply_unavailable'))
  })

  it('reads the original of an answer the thread has not loaded', async () => {
    // Only the two members of the conversation may read it, by id and no other way.
    expect((await createChat(ida.client).message(hers)).data).toMatchObject({ id: hers, body: 'Liest du mit?' })
    expect((await createChat(carla.client).message(hers)).data).toBeNull()
    expect((await createChat(ida.client).message('00000000-0000-4000-8000-000000000000')).data).toBeNull()
    // A malformed id is no message either (not an error the thread would show).
    expect((await createChat(ida.client).message('keine-uuid')).data).toBeNull()
  })
})
