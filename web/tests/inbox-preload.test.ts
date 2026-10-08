import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createChat } from '@/data/chat'
import { useChatStore } from '@/stores/chat'
import { useInboxStore } from '@/stores/inbox'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * Friends is read before she taps the tab (stores/inbox.ts `preload`, called by the
 * signed-in shell when idle) and a chat of the list is warmed (stores/chat.ts `warm`):
 * the first visit finds the data, a later one shows it at once and reads again quietly.
 * A skeleton is only the state "nothing yet": `status` `idle` / `loading` with an empty list.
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

/** What the screen decides from (pages/friends/index.vue): skeleton while nothing is here and a read is due or running. */
const skeleton = (inbox: ReturnType<typeof useInboxStore>) =>
  inbox.isEmpty && (inbox.status === 'idle' || inbox.status === 'loading')

describe('Friends read before it is opened', () => {
  afterEach(closeApp)

  it('is there when the tab opens: no skeleton at any moment of the visit', async () => {
    const [bea, anna] = [await member('Bea Vorab'), await member('Anna Vorab')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Schön, dass du da bist')

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    expect(skeleton(inbox)).toBe(true)

    await inbox.preload(bea.id)
    expect(inbox.status).toBe('ready')
    expect(inbox.conversations).toHaveLength(1)
    expect(inbox.unreadTotal).toBe(1)
    expect(inbox.hasNews).toBe(true)

    // She taps the tab: the screen opens on what is here, every step of the way.
    const seen: boolean[] = [skeleton(inbox)]
    const opening = inbox.open(bea.id)
    seen.push(skeleton(inbox))
    await opening
    seen.push(skeleton(inbox))
    expect(seen).toEqual([false, false, false])
    expect(inbox.conversations).toHaveLength(1)
  })

  it('shows what it has while a later visit reads again, and takes what changed in place', async () => {
    const [bea, anna, cora] = [await member('Bea Zurück'), await member('Anna Zurück'), await member('Cora Zurück')]
    await connectMembers(anna, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.open(bea.id)
    expect(inbox.conversations).toHaveLength(1)

    // Something happens while she is on another tab and the live channel missed it.
    await connectMembers(cora, bea)
    const reading = inbox.open(bea.id)
    expect(inbox.status).toBe('ready')
    expect(inbox.conversations).toHaveLength(1)
    expect(skeleton(inbox)).toBe(false)
    await reading
    expect(inbox.conversations).toHaveLength(2)
    expect(skeleton(inbox)).toBe(false)
  })

  it('opened while the preload is still reading, waits for that read instead of starting another', async () => {
    const [bea, anna] = [await member('Bea Gleich'), await member('Anna Gleich')]
    await connectMembers(anna, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    const preloading = inbox.preload(bea.id)
    // Faster than the read: a true first load, a skeleton, but one read for both.
    expect(inbox.status).toBe('loading')
    const opening = inbox.open(bea.id)
    await Promise.all([preloading, opening])
    expect(inbox.status).toBe('ready')
    expect(inbox.conversations).toHaveLength(1)
  })

  it('an empty Friends is empty, not loading, once it was read', async () => {
    const bea = await member('Bea Leer')
    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.preload(bea.id)
    expect(inbox.status).toBe('ready')
    expect(inbox.isEmpty).toBe(true)
    expect(skeleton(inbox)).toBe(false)
  })

  it('keeps the live updates and the tab dot right after a preload', async () => {
    const [bea, anna, cora] = [await member('Bea Dot'), await member('Anna Dot'), await member('Cora Dot')]
    const annas = await connectMembers(anna, bea)
    const coras = await connectMembers(cora, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.preload(bea.id)
    expect(inbox.hasNews).toBe(false)

    inbox.applyEvent({ type: 'message.new', message: await say(anna, annas, 'Hallo') })
    inbox.applyEvent({ type: 'message.new', message: await say(cora, coras, 'Hi') })
    expect(inbox.unreadTotal).toBe(2)
    expect(inbox.hasNews).toBe(true)
    inbox.applyEvent({ type: 'message.read', conversationId: annas, readerId: bea.id, upTo: '', readAt: '' })
    expect(inbox.unreadTotal).toBe(1)
  })

  it('a different member on the device starts from nothing, not from the last one’s Friends', async () => {
    const [bea, anna, cora] = [await member('Bea Eins'), await member('Anna Eins'), await member('Cora Eins')]
    await connectMembers(anna, bea)

    launchApp(newDevice(), { backend: bea.client })
    const inbox = useInboxStore()
    await inbox.preload(bea.id)
    expect(inbox.conversations).toHaveLength(1)

    vi.stubGlobal('useBackend', () => cora.client)
    await inbox.preload(cora.id)
    expect(inbox.ownerId).toBe(cora.id)
    expect(inbox.conversations).toHaveLength(0)
  })
})

describe('a chat warmed before it is opened', () => {
  afterEach(closeApp)

  it('stands at once: head data, messages, no loading state', async () => {
    const [bea, anna] = [await member('Bea Warm'), await member('Anna Warm')]
    const annas = await connectMembers(anna, bea)
    await say(anna, annas, 'Erste')
    await say(anna, annas, 'Zweite')

    launchApp(newDevice(), { backend: bea.client })
    const chat = useChatStore()
    await chat.warm(annas, anna.id, false)
    expect(chat.status).toBe('idle')
    expect(chat.conversationId).toBeNull()
    expect(chat.companions[anna.id]?.profile?.name).toBe('Anna Warm')

    const opening = chat.open(annas)
    // Cached: ready before the read comes back, with the messages in place.
    expect(chat.status).toBe('ready')
    expect(chat.info?.name).toBe('Anna Warm')
    expect(chat.thread?.messages.filter((m) => m.kind === 'text').map((m) => m.body)).toEqual(['Erste', 'Zweite'])
    await opening
    expect(chat.status).toBe('ready')
    expect(chat.thread?.messages.filter((m) => m.kind === 'text')).toHaveLength(2)
  })

  it('leaves a thread that is open alone, and one that cannot be read uncached', async () => {
    const [bea, anna, cora] = [await member('Bea Offen'), await member('Anna Offen'), await member('Cora Offen')]
    const annas = await connectMembers(anna, bea)

    launchApp(newDevice(), { backend: bea.client })
    const chat = useChatStore()
    const opening = chat.open(annas)
    await chat.warm(annas, anna.id, false)
    await opening
    expect(chat.status).toBe('ready')

    // A conversation she is not part of: RLS says nothing, nothing is cached.
    const strangers = await connectMembers(anna, cora)
    await chat.warm(strangers, cora.id, false)
    await chat.open(strangers)
    expect(chat.status).not.toBe('ready')
  })
})
