import { afterEach, describe, expect, it } from 'vitest'
import { createBuddyReads } from '@/data/buddyReads'
import { createChat, newClientId } from '@/data/chat'
import { useBuddyReadStore } from '@/stores/buddyRead'
import { useChatStore } from '@/stores/chat'
import { useRealtimeStore } from '@/stores/realtime'
import { useSessionStore } from '@/stores/session'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { tinyJpeg } from './support/photo'
import { sleep } from './support/stack'

/**
 * Chapter threads in the chat store and the buddy read store (stores/chat.ts, stores/buddyRead.ts, docs/plans/groups.md, G12) against
 * the stack: a comment goes by chapter and never into the group chat, the counts and the marker, the veil (a photo of a chapter
 * she has not opened is never signed, a spoiler photo only when she taps it), and a comment from another member arriving live
 * under its chapter. The veil's arithmetic is the layer's (`chat-layer-veil.test.ts`).
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function until(check: () => boolean, what: string, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return
    await sleep(50)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

function launchAs(who: Member) {
  launchApp(newDevice(), { backend: who.client })
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: who.id } as never
  return { chat: useChatStore(), buddy: useBuddyReadStore(), live: useRealtimeStore() }
}

/** A group of three, Ida its admin, with the buddy read „Emma“ in three chapters. */
async function setup() {
  const [ida, berit, clara] = [await member('Ida Kapitel'), await member('Berit Kapitel'), await member('Clara Kapitel')]
  await connectMembers(ida, berit)
  await connectMembers(ida, clara)
  const group = await makeGroup(ida, [berit, clara], 'Kapitel-Runde')
  const reads = createBuddyReads(ida.client)
  const read = (await reads.create(group, { title: 'Emma', author: null, cover: null, isbn: null }, newClientId())).data!
  await reads.setChapters(read, { from: 'count', count: 3 })
  const chapters = (await reads.get(read)).data!.chapters
  return { ida, berit, clara, group, read, chapters }
}

describe('a chapter thread in the chat store', () => {
  afterEach(async () => {
    await useRealtimeStore().stop()
    closeApp()
  })

  it('keeps a chapter\'s comments apart from the group chat and from the other chapters', async () => {
    const { ida, berit, group, read, chapters } = await setup()
    const one = chapters[0]!.id
    const two = chapters[1]!.id
    await createChat(berit.client).send(group, 'Im Chat', newClientId())
    await createChat(berit.client).send(group, 'Zu Kapitel eins', newClientId(), null, { chapterId: one })
    await createChat(berit.client).send(group, 'Zu Kapitel zwei', newClientId(), null, { chapterId: two })

    const { chat, buddy } = launchAs(ida)
    await buddy.load(read)
    await chat.open(group)
    expect(chat.key).toBe(group)
    expect(chat.items.filter((i) => i.kind === 'text').map((i) => i.body)).toEqual(['Im Chat'])

    await chat.open(group, one)
    expect(chat.key).toBe(`${group}#${one}`)
    expect(chat.chapterId).toBe(one)
    expect(chat.items.map((i) => i.body)).toEqual(['Zu Kapitel eins'])

    await chat.open(group, two)
    expect(chat.items.map((i) => i.body)).toEqual(['Zu Kapitel zwei'])
    // Back in the chat: its thread is where she left it, untouched by the chapters.
    await chat.open(group)
    expect(chat.items.filter((i) => i.kind === 'text').map((i) => i.body)).toEqual(['Im Chat'])
  })

  it('sends a comment into its chapter with the Spoiler mark once, and the others get it veiled', async () => {
    const { ida, berit, group, read, chapters } = await setup()
    const one = chapters[0]!.id
    const mine = launchAs(ida)
    await mine.buddy.load(read)
    await mine.chat.open(group, one)
    mine.chat.attach(ida.id)

    mine.chat.spoilerNext = true
    expect(mine.chat.send('Der Täter ist ...')).toBe(true)
    // The chip marks one comment: the next one is plain.
    expect(mine.chat.spoilerNext).toBe(false)
    expect(mine.chat.send('Aber sonst ein schönes Kapitel')).toBe(true)
    await until(() => mine.chat.items.filter((i) => i.delivery === 'sent' && i.kind === 'text').length === 2, 'both stored')

    const stored = (await createChat(berit.client).messages(group, { chapterId: one })).data!.messages.reverse()
    expect(stored.map((m) => [m.body, m.spoiler, m.chapterId])).toEqual([
      ['Der Täter ist ...', true, one],
      ['Aber sonst ein schönes Kapitel', false, one],
    ])
    // Not in the group chat.
    expect((await createChat(berit.client).messages(group)).data!.messages.map((m) => m.body)).not.toContain('Der Täter ist ...')

    // Berit reads the thread: Ida's spoiler comment is a veil until she taps it, the plain one is words.
    await useRealtimeStore().stop()
    closeApp()
    const hers = launchAs(berit)
    await hers.buddy.load(read)
    expect(await hers.buddy.setMarker(read, 1)).toBeNull()
    await hers.chat.open(group, one)
    const [spoiler, plain] = hers.chat.items.filter((i) => i.kind === 'text')
    expect(spoiler).toMatchObject({ spoiler: true, veiled: true })
    expect(plain).toMatchObject({ spoiler: false, veiled: false })
    hers.chat.reveal(spoiler!.key)
    expect(hers.chat.items.find((i) => i.key === spoiler!.key)).toMatchObject({ veiled: false })
  })

  it('never signs a photo of a chapter she has not opened, nor a spoiler photo before she taps it', async () => {
    const { ida, berit, group, read, chapters } = await setup()
    const one = chapters[0]!.id
    const chat = createChat(ida.client)
    const stored = await chat.uploadPhoto(group, tinyJpeg())
    const plain = await chat.sendMedia(group, { kind: 'image', path: stored.data!, width: 2, height: 2 }, newClientId(), null, { chapterId: one })
    const stored2 = await chat.uploadPhoto(group, tinyJpeg())
    const veiled = await chat.sendMedia(group, { kind: 'image', path: stored2.data!, width: 2, height: 2 }, newClientId(), null, { chapterId: one, spoiler: true })
    expect(plain.error).toBeNull()
    expect(veiled.error).toBeNull()

    const { chat: hers, buddy } = launchAs(berit)
    await buddy.load(read)
    // Marker 0: chapter 1 is veiled for her. She opens the thread anyway (the address), nothing of it is signed.
    await hers.open(group, one)
    expect(hers.chapterOpen).toBe(false)
    await sleep(300)
    expect(hers.items.map((i) => i.media?.url ?? null)).toEqual([null, null])

    // Through „Trotzdem öffnen“ the chapter is open: the plain photo is signed, the spoiler photo still is not.
    buddy.peek(one)
    expect(hers.chapterOpen).toBe(true)
    await until(() => hers.items.some((i) => i.media?.url), 'the plain photo signed')
    const [first, second] = hers.items
    expect([first!.media?.url, second!.media?.url].map((u) => !!u)).toEqual([true, false])
    expect(second).toMatchObject({ veiled: true })

    // A tap on the veiled one signs it.
    hers.reveal(second!.key)
    await until(() => !!hers.items.find((i) => i.key === second!.key)?.media?.url, 'the spoiler photo signed on tap')
  })

  it('counts new comments as numbers and moves her marker, putting it back when the database refuses', async () => {
    const { ida, berit, group, read, chapters } = await setup()
    await createChat(berit.client).send(group, 'Eins', newClientId(), null, { chapterId: chapters[0]!.id })
    await createChat(berit.client).send(group, 'Zwei', newClientId(), null, { chapterId: chapters[0]!.id })

    const { buddy } = launchAs(ida)
    await buddy.loadList(group)
    expect(buddy.newCommentsOf(group)).toBe(0) // veiled: not started
    expect(await buddy.load(read)).toBeNull()
    expect(buddy.reads[read]!.chapters[0]).toMatchObject({ count: 2, unread: 2 })
    expect(buddy.chapterOpen(chapters[0]!.id)).toBe(false)

    expect(await buddy.setMarker(read, 1)).toBeNull()
    expect(buddy.reads[read]!.readThrough).toBe(1)
    expect(buddy.chapterOpen(chapters[0]!.id)).toBe(true)
    expect(buddy.chapterOpen(chapters[1]!.id)).toBe(false)
    await until(() => buddy.newCommentsOf(group) === 2, 'the pill counts both')

    // Out of range: her old marker comes back with the sentence.
    expect(await buddy.setMarker(read, 9)).toBe('Dieses Kapitel gibt es nicht.')
    expect(buddy.reads[read]!.readThrough).toBe(1)
    // Reading the thread takes its news away.
    buddy.noteRead(chapters[0]!.id)
    expect(buddy.newCommentsOf(group)).toBe(0)
  })

  it('has no custom title of a chapter ahead of her marker; opening it anyway asks for that one, and a later read keeps it', async () => {
    const { ida, berit, read, chapters } = await setup()
    await createBuddyReads(ida.client).rename(chapters[1]!.id, 'Effis Tod')
    const ahead = chapters[1]!.id

    const { buddy } = launchAs(berit)
    window.localStorage.clear()
    expect(await buddy.load(read)).toBeNull()
    // Not started: the renamed chapter is told without a title; the division's own „Kapitel 1“ is told.
    expect(buddy.reads[read]!.chapters.map((c) => c.title)).toEqual(['Kapitel 1', '', 'Kapitel 3', 'Das ganze Buch'])
    // „Trotzdem öffnen“: the title is asked for, that chapter's only.
    buddy.peek(ahead)
    await until(() => buddy.reads[read]!.chapters[1]!.title === 'Effis Tod', 'the title of the chapter she opened')
    expect(buddy.reads[read]!.chapters[2]!.title).toBe('Kapitel 3')
    // A later read of the screen (a live `buddy_read.changed`) brings it back from the device's peek.
    expect(await buddy.load(read, { force: true })).toBeNull()
    await until(() => buddy.reads[read]!.chapters[1]!.title === 'Effis Tod', 'the peeked title after a new read')
    // Her marker past it: the database tells it without asking.
    expect(await buddy.setMarker(read, 2)).toBeNull()
    await until(() => buddy.reads[read]!.readThrough === 2, 'the marker')
    window.localStorage.clear()
    expect(await buddy.load(read, { force: true })).toBeNull()
    expect(buddy.reads[read]!.chapters[1]!.title).toBe('Effis Tod')
  })

  it('receives a comment over the live channel under its chapter, and only there', async () => {
    const { ida, berit, group, read, chapters } = await setup()
    const one = chapters[0]!.id
    const { chat, buddy, live } = launchAs(ida)
    await buddy.load(read)
    await buddy.setMarker(read, 1)
    await live.start(ida.id)
    chat.attach(ida.id)
    await chat.open(group, one)
    // Joined, not joining: a broadcast written before the join is gone, Realtime replays nothing, so a comment
    // sent into that window never arrives and the wait below times out. `live.start` resolves as soon as the
    // socket is asked to join (about 20 ms on an idle stack, longer while CI's three files run), and this test
    // failed exactly there in run 40667747250. `chat-store-groups.test.ts` waits the same way before it sends.
    await until(() => live.status === 'live', 'the channel')

    await createChat(berit.client).send(group, 'Live in Kapitel eins', newClientId(), null, { chapterId: one })
    await until(() => chat.items.some((i) => i.body === 'Live in Kapitel eins'), 'the comment live')
    expect(chat.items.find((i) => i.body === 'Live in Kapitel eins')).toMatchObject({ senderId: berit.id, mine: false })
    // The chapter's count follows, as a number.
    await until(() => buddy.reads[read]!.chapters[0]!.count === 1, 'the count')
    // A chat line is the chat's: it does not land in the chapter.
    await createChat(berit.client).send(group, 'Im Gruppenchat', newClientId())
    await sleep(500)
    expect(chat.items.some((i) => i.body === 'Im Gruppenchat')).toBe(false)
  })
})
