import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import { useInboxStore } from '@/stores/inbox'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * The Inbox store (stores/inbox.ts) is what the screen and the tab dot show:
 * one list of conversations by their latest message with their unread counts,
 * moved by what the live channel delivers without reading the whole inbox again
 * (r10, „wie bei WhatsApp“: a message puts its chat at the top). The order and the
 * counts as the database gives them are in inbox.test.ts; this is the live step.
 * The rule itself — also for a chat without any message — is inbox-sort.test.ts.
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

describe('a message arriving while she looks at the inbox', () => {
  afterEach(closeApp)

  it('moves its row to the top, counts it as unread and lights the dot, without a read', async () => {
    const [bea, anna, cora] = [await member('Bea Live'), await member('Anna Früher'), await member('Cora Später')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations.map((c) => c.conversationId)).toHaveLength(2)
    expect(inbox.hasNews).toBe(false)
    const [first] = inbox.conversations
    expect(first!.conversationId).not.toBe(annas)

    inbox.applyEvent({ type: 'message.new', message: await say(anna, annas, 'Bist du am Samstag da?') })

    // The one list, by the latest message: her chat is at the top, the other below it (r10, „wie bei WhatsApp“).
    expect(inbox.conversations.map((c) => c.conversationId)).toEqual([annas, coras])
    expect(inbox.conversations[0]).toMatchObject({
      conversationId: annas,
      unread: 1,
      lastMessage: { preview: 'Bist du am Samstag da?', mine: false },
    })
    expect(inbox.unreadTotal).toBe(1)
    expect(inbox.hasNews).toBe(true)
  })

  it('counts every further one, and moves her own message up without counting it', async () => {
    const [bea, anna, cora] = [await member('Bea Zählt'), await member('Anna Zuerst'), await member('Cora Danach')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)

    inbox.applyEvent({ type: 'message.new', message: await say(anna, annas, 'Hallo Bea') })
    inbox.applyEvent({ type: 'message.new', message: await say(anna, annas, 'Bist du auch dabei?') })
    inbox.applyEvent({ type: 'message.new', message: await say(cora, coras, 'Wie war dein Wochenende?') })
    expect(inbox.conversations.map((c) => [c.conversationId, c.unread])).toEqual([[coras, 1], [annas, 2]])
    expect(inbox.unreadTotal).toBe(3)

    // Her own line is prefixed in the preview, moves the chat up, and is no news.
    inbox.applyEvent({ type: 'message.new', message: await say(bea, annas, 'Ich bin dabei') })
    expect(inbox.conversations[0]).toMatchObject({ conversationId: annas, unread: 2, lastMessage: { mine: true } })
    expect(inbox.unreadTotal).toBe(3)

    // Read on another device: the count there drops.
    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(1)
    expect(inbox.conversations.find((c) => c.conversationId === annas)!.unread).toBe(0)
  })
})
