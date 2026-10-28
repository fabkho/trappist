import { describe, expect, it } from 'vitest'
import { createBuddyReads, peekKey, toBuddyRead, toBuddySummaries, chapterArgs } from '@/data/buddyReads'
import { createChat, newClientId, toMessage } from '@/data/chat'
import { toRealtimeEvent } from '@/data/realtime'
import { translateChatError } from '@/data/chat'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'

/**
 * Buddy reads' data layer (data/buddyReads.ts, docs/plans/groups.md, „Buddy reads“) against the stack: an admin starts one and
 * divides it, a member cannot, the marker, the screen's shape, the pill's counts, a comment with its chapter and nowhere else,
 * and the live events' names. The rules of who may are pgTAP's (`buddy_reads_test.sql`); this is what the client says of them.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

/** A group of three (Ida admin) with a buddy read of „Emma“ divided in three. */
async function readOf3() {
  const [ida, berit, clara] = [await member('Ida Lesen'), await member('Berit Lesen'), await member('Clara Lesen')]
  await connectMembers(ida, berit)
  await connectMembers(ida, clara)
  const group = await makeGroup(ida, [berit, clara], 'Lese-Runde')
  const reads = createBuddyReads(ida.client)
  const made = await reads.create(group, { title: 'Emma', author: 'Jane Austen', cover: null, isbn: null }, newClientId())
  if (made.error !== null) throw new Error(made.error)
  const divided = await reads.setChapters(made.data, { from: 'count', count: 3 })
  if (divided.error !== null) throw new Error(divided.error)
  return { ida, berit, clara, group, read: made.data }
}

describe('a buddy read as an admin makes it', () => {
  it('is started, divided in three and read back with its book, chapters (the whole book last) and herself', async () => {
    const { ida, group, read } = await readOf3()
    const screen = (await createBuddyReads(ida.client).get(read)).data!
    expect(screen).toMatchObject({ id: read, conversationId: group, status: 'active', chaptersFrom: 'count', readThrough: 0, canManage: true })
    expect(screen.book).toMatchObject({ title: 'Emma', author: 'Jane Austen', cover: null })
    expect(screen.chapters.map((c) => [c.position, c.kind, c.title, c.count, c.unread])).toEqual([
      [1, 'chapter', 'Kapitel 1', 0, 0],
      [2, 'chapter', 'Kapitel 2', 0, 0],
      [3, 'chapter', 'Kapitel 3', 0, 0],
      [4, 'end', 'Das ganze Buch', 0, 0],
    ])
    const list = (await createBuddyReads(ida.client).list(group)).data!
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: read, status: 'active', chapterCount: 3, readThrough: 0, unread: 0 })
  })

  it('divides by pages with the pages on each chapter', async () => {
    const { ida, read } = await readOf3()
    // Chapters without comments may be divided again.
    expect((await createBuddyReads(ida.client).setChapters(read, { from: 'pages', pageCount: 120, per: 50 })).data).toBe(3)
    const screen = (await createBuddyReads(ida.client).get(read)).data!
    expect(screen.chaptersFrom).toBe('pages')
    expect(screen.chapters.filter((c) => c.kind === 'chapter').map((c) => c.pages)).toEqual([[1, 50], [51, 100], [101, 120]])
  })

  it('is refused to a member, in her words: only admins divide, start, finish and archive', async () => {
    const { berit, group, read } = await readOf3()
    const mine = createBuddyReads(berit.client)
    expect((await mine.create(group, { title: 'X', author: null, cover: null, isbn: null }, newClientId())).error).toBe('Das dürfen nur Admins.')
    expect((await mine.setChapters(read, { from: 'count', count: 5 })).error).toBe('Das dürfen nur Admins.')
    expect((await mine.finish(read)).error).toBe('Das dürfen nur Admins.')
    expect((await mine.archive(read)).error).toBe('Das dürfen nur Admins.')
    // She reads it, though, and the screen says she may not manage it.
    expect((await mine.get(read)).data).toMatchObject({ canManage: false })
  })

  it('holds at most three active ones', async () => {
    const { ida, group } = await readOf3()
    const reads = createBuddyReads(ida.client)
    for (const title of ['Zwei', 'Drei']) expect((await reads.create(group, { title, author: null, cover: null, isbn: null }, newClientId())).error).toBeNull()
    expect((await reads.create(group, { title: 'Vier', author: null, cover: null, isbn: null }, newClientId())).error).toBe('Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.')
  })

  it('finishes and archives: finished is still written in, archived is read-only, and an admin takes either back', async () => {
    const { ida, berit, group, read } = await readOf3()
    const reads = createBuddyReads(ida.client)
    const chapter = (await reads.get(read)).data!.chapters[0]!
    expect((await reads.finish(read)).error).toBeNull()
    expect((await reads.list(group)).data![0]!.status).toBe('finished')
    const comment = await createChat(berit.client).send(group, 'Nach der letzten Seite', newClientId(), null, { chapterId: chapter.id })
    expect(comment.error).toBeNull()
    expect((await reads.archive(read)).error).toBeNull()
    expect((await createChat(berit.client).send(group, 'Zu spät', newClientId(), null, { chapterId: chapter.id })).error).toBe('Dieser Buddy-Read ist archiviert.')
    expect((await reads.reopen(read)).error).toBeNull()
    expect((await reads.list(group)).data![0]!.status).toBe('active')
  })
})

describe('her marker', () => {
  it('is hers, 0 … the last chapter, and others see it as a face on the chapter', async () => {
    const { ida, berit, read } = await readOf3()
    expect((await createBuddyReads(berit.client).setMark(read, 2)).error).toBeNull()
    expect((await createBuddyReads(berit.client).get(read)).data).toMatchObject({ readThrough: 2 })
    const seen = (await createBuddyReads(ida.client).get(read)).data!
    expect(seen.readThrough).toBe(0)
    expect(seen.marks.map((m) => [m.name, m.readThrough])).toEqual([['Berit Lesen', 2]])
    expect((await createBuddyReads(berit.client).setMark(read, 4)).error).toBe('Dieses Kapitel gibt es nicht.')
  })
})

describe('custom chapters (D26)', () => {
  it('are inserted in front of a chapter with a title, and every marker stays on its chapter', async () => {
    const { ida, berit, clara, read } = await readOf3()
    expect((await createBuddyReads(berit.client).setMark(read, 2)).error).toBeNull()
    expect((await createBuddyReads(clara.client).setMark(read, 0)).error).toBeNull()
    const reads = createBuddyReads(ida.client)
    const first = (await reads.get(read)).data!.chapters[0]!
    expect((await reads.addChapter(read, 'Prolog', first.id)).error).toBeNull()

    const screen = (await reads.get(read)).data!
    expect(screen.chapters.map((c) => [c.position, c.kind, c.title])).toEqual([
      [1, 'chapter', 'Prolog'],
      [2, 'chapter', 'Kapitel 1'],
      [3, 'chapter', 'Kapitel 2'],
      [4, 'chapter', 'Kapitel 3'],
      [5, 'end', 'Das ganze Buch'],
    ])
    // Berit was „bis Kapitel 2“ (position 2): she still is, which is position 3 now; her list row says so by title.
    const seen = (await createBuddyReads(berit.client).get(read)).data!
    expect(seen.readThrough).toBe(3)
    expect(seen.chapters.find((c) => c.position === seen.readThrough)!.title).toBe('Kapitel 2')
    const list = (await createBuddyReads(berit.client).list(screen.conversationId)).data!
    expect(list[0]).toMatchObject({ readThrough: 3, readThroughTitle: 'Kapitel 2', chapterCount: 4 })
    expect((await createBuddyReads(clara.client).list(screen.conversationId)).data![0]).toMatchObject({ readThrough: 0, readThroughTitle: null })
  })

  it('go behind a chapter by the one that follows it, and before „Das ganze Buch“ at the end', async () => {
    const { ida, read } = await readOf3()
    const reads = createBuddyReads(ida.client)
    const chapters = (await reads.get(read)).data!.chapters
    // „Danach“ on Kapitel 1 is „davor“ on Kapitel 2 (insertBefore).
    expect((await reads.addChapter(read, 'Zwischenspiel', chapters[1]!.id)).error).toBeNull()
    expect((await reads.addChapter(read, 'Epilog', chapters[3]!.id)).error).toBeNull()
    expect((await reads.get(read)).data!.chapters.map((c) => c.title)).toEqual([
      'Kapitel 1',
      'Zwischenspiel',
      'Kapitel 2',
      'Kapitel 3',
      'Epilog',
      'Das ganze Buch',
    ])
  })

  it('keep their title back from a member until her marker is past them, and an admin always has it', async () => {
    const { ida, berit, group, read } = await readOf3()
    const reads = createBuddyReads(ida.client)
    const chapters = (await reads.get(read)).data!.chapters
    await reads.addChapter(read, 'Effis Tod', chapters[2]!.id)
    const asAdmin = (await reads.get(read)).data!
    expect(asAdmin.chapters.map((c) => c.title)).toEqual(['Kapitel 1', 'Kapitel 2', 'Effis Tod', 'Kapitel 3', 'Das ganze Buch'])

    const member = createBuddyReads(berit.client)
    const seen = (await member.get(read)).data!
    // Counts and positions are still told; the title of the custom chapter is not (the app has no word for it: an empty one).
    expect(seen.chapters.map((c) => [c.position, c.title])).toEqual([[1, 'Kapitel 1'], [2, 'Kapitel 2'], [3, ''], [4, 'Kapitel 3'], [5, 'Das ganze Buch']])
    expect((await member.chapterTitle(seen.chapters[2]!.id)).data).toBe('Effis Tod')
    await member.setMark(read, 3)
    expect((await member.get(read)).data!.chapters[2]!.title).toBe('Effis Tod')
    expect((await member.list(group)).data![0]).toMatchObject({ readThrough: 3, readThroughTitle: 'Effis Tod' })
    const stranger = await signUpMember('Fremde Lesende')
    await completeMember(stranger)
    expect((await createBuddyReads(stranger.client).chapterTitle(seen.chapters[2]!.id)).error).toBe('Dieses Kapitel gibt es nicht mehr.')
  })

  it('are an admin\'s: a member is told, a title is needed, a stranger\'s chapter is none', async () => {
    const { ida, berit, read } = await readOf3()
    const first = (await createBuddyReads(ida.client).get(read)).data!.chapters[0]!
    expect((await createBuddyReads(berit.client).addChapter(read, 'Prolog', first.id)).error).toBe('Das dürfen nur Admins.')
    expect((await createBuddyReads(ida.client).addChapter(read, null, first.id)).error).toBe('Bitte gib zwischen 1 und 100 Kapitel an.')
    expect((await createBuddyReads(ida.client).addChapter(read, 'Prolog', newClientId())).error).toBe('Dieses Kapitel gibt es nicht mehr.')
    expect((await createBuddyReads(ida.client).get(read)).data!.chapters).toHaveLength(4)
  })
})

describe('a comment in a chapter', () => {
  it('is read in its chapter only, never in the group chat, and counted as numbers', async () => {
    const { ida, berit, group, read } = await readOf3()
    const chapter = (await createBuddyReads(ida.client).get(read)).data!.chapters[0]!
    const sent = await createChat(berit.client).send(group, 'Emma ist unmöglich', newClientId(), null, { chapterId: chapter.id, spoiler: true })
    expect(sent.data).toMatchObject({ chapterId: chapter.id, spoiler: true, body: 'Emma ist unmöglich' })

    const chat = createChat(ida.client)
    expect((await chat.messages(group)).data!.messages.map((m) => m.body)).not.toContain('Emma ist unmöglich')
    expect((await chat.messages(group, { chapterId: chapter.id })).data!.messages.map((m) => [m.body, m.spoiler])).toEqual([['Emma ist unmöglich', true]])

    // Ida has not started: the chapter counts its comment, her pill does not (it counts what she may read).
    const screen = (await createBuddyReads(ida.client).get(read)).data!
    expect(screen.chapters[0]).toMatchObject({ count: 1, unread: 1 })
    expect((await createBuddyReads(ida.client).list(group)).data![0]!.unread).toBe(0)
    await createBuddyReads(ida.client).setMark(read, 1)
    expect((await createBuddyReads(ida.client).list(group)).data![0]!.unread).toBe(1)
    // Her read of the thread moves her cursor: the news is gone.
    expect((await chat.markRead(group, null, chapter.id)).error).toBeNull()
    expect((await createBuddyReads(ida.client).list(group)).data![0]!.unread).toBe(0)
  })

  it('refuses a voice message in a chapter, in her words', async () => {
    const { ida, group, read } = await readOf3()
    const chapter = (await createBuddyReads(ida.client).get(read)).data!.chapters[0]!
    const voice = await createChat(ida.client).sendMedia(group, { kind: 'voice', path: `${group}/${ida.id}/x.webm`, durationMs: 2000, peaks: null }, newClientId(), null, { chapterId: chapter.id })
    expect(voice.error).toBe('Sprachnachrichten gehören in den Gruppenchat.')
  })
})

describe('the shapes', () => {
  const urls = { avatar: (p: string) => `A:${p}`, cover: (p: string) => `C:${p}` }

  it('maps the screen: pages as a pair, covers and faces as URLs, the book\'s cover path kept for a „Stelle“', () => {
    const screen = toBuddyRead(
      {
        id: 'r',
        conversation_id: 'g',
        status: 'finished',
        book: { title: 'Emma', author: 'J. A.', cover: 'books/x.jpg' },
        source_post_id: null,
        chapters_from: 'pages',
        created_at: '2027-05-03T10:00:00Z',
        chapters: [{ id: 'k', position: 1, kind: 'chapter', title: 'Kapitel 1', pages: { start: 1, end: 50 }, count: 4, unread: 2 }],
        marks: [{ id: 'm', name: 'Mira', avatar_path: 'a.jpg', updated_at: 't', read_through: 1 }],
        read_through: 1,
        can_manage: false,
      },
      urls,
    )
    expect(screen.book).toEqual({ title: 'Emma', author: 'J. A.', cover: 'C:books/x.jpg', isbn: null, coverPath: 'books/x.jpg' })
    expect(screen.chapters[0]).toMatchObject({ pages: [1, 50], count: 4, unread: 2 })
    expect(screen.marks).toEqual([{ memberId: 'm', name: 'Mira', avatarUrl: 'A:a.jpg', readThrough: 1 }])
  })

  it('maps the list and says no list is an empty one', () => {
    expect(toBuddySummaries(null, urls)).toEqual([])
    const [read] = toBuddySummaries(
      [{ id: 'r', status: 'active', book: { title: 'Emma' }, source_post_id: 'p', chapter_count: 22, read_through: 6, unread: 4, created_at: 'a', finished_at: null, archived_at: null }],
      urls,
    )
    expect(read).toMatchObject({ id: 'r', sourceId: 'p', chapterCount: 22, readThrough: 6, unread: 4 })
  })

  it('names the chapter her marker stands on: the database\'s title, „Kapitel n“ from an older one, none when not started', () => {
    const row = { id: 'r', status: 'active' as const, book: { title: 'Emma' }, source_post_id: null, chapter_count: 22, unread: 0, created_at: 'a', finished_at: null, archived_at: null }
    const [custom, older, none] = toBuddySummaries(
      [
        { ...row, read_through: 3, read_through_title: 'Prolog' },
        { ...row, read_through: 6 },
        { ...row, read_through: 0, read_through_title: null },
      ],
      urls,
    )
    expect([custom!.readThroughTitle, older!.readThroughTitle, none!.readThroughTitle]).toEqual(['Prolog', 'Kapitel 6', null])
  })

  it('maps a title the database kept back to an empty one', () => {
    const screen = toBuddyRead(
      {
        id: 'r', conversation_id: 'g', status: 'active', book: { title: 'Emma' }, source_post_id: null, chapters_from: 'count', created_at: 't',
        chapters: [{ id: 'k', position: 1, kind: 'chapter', title: null, pages: null, count: 0, unread: 0 }], marks: [], read_through: 0, can_manage: false,
      },
      urls,
    )
    expect(screen.chapters[0]!.title).toBe('')
  })

  it('asks for a chapter in front of another one: `p_before`, the title in the same call', async () => {
    const calls: [string, Record<string, unknown>][] = []
    const reads = createBuddyReads({ rpc: async (name: string, args: Record<string, unknown>) => (calls.push([name, args]), { data: null, error: null }) } as never)
    await reads.addChapter('r', 'Prolog', 'k1')
    await reads.addChapter('r')
    expect(calls).toEqual([
      ['add_buddy_chapter', { p_buddy_read: 'r', p_title: 'Prolog', p_before: 'k1' }],
      ['add_buddy_chapter', { p_buddy_read: 'r', p_title: null, p_before: null }],
    ])
  })

  it('asks the database for a division as it counts: one each by default, 50 pages a part', () => {
    expect(chapterArgs({ from: 'count', count: 22 })).toEqual({ p_from: 'count', p_count: 22, p_per: 1, p_page_count: null })
    expect(chapterArgs({ from: 'pages', pageCount: 300 })).toEqual({ p_from: 'pages', p_count: null, p_per: 50, p_page_count: 300 })
  })

  it('keeps a member\'s peeks under her own key', () => {
    expect(peekKey('a')).not.toBe(peekKey('b'))
  })

  it('words the refusals a buddy read raises', () => {
    expect(translateChatError('buddy_chapter_has_comments')).toBe('Ein Kapitel mit Kommentaren lässt sich nicht entfernen.')
    expect(translateChatError('buddy_read_unavailable')).toBe('Diesen Buddy-Read gibt es nicht mehr.')
  })

  it('has a message\'s chapter and spoiler, and the line\'s buddy read', () => {
    const base = { id: 'm', conversation_id: 'g', sender_id: 's', kind: 'text' as const, body: 'Hallo', client_id: null, created_at: 't', read_at: null }
    expect(toMessage({ ...base, chapter_id: 'k', spoiler: true })).toMatchObject({ chapterId: 'k', spoiler: true, buddyReadId: null })
    expect(toMessage(base)).toMatchObject({ chapterId: null, spoiler: false })
    expect(toMessage({ ...base, kind: 'system', body: 'buddy_read_started', buddy_read_id: 'r' })).toMatchObject({ buddyReadId: 'r' })
  })
})

describe('the live events of a chapter', () => {
  const row = { id: 'm', conversation_id: 'g', sender_id: 's', kind: 'text', body: 'Hallo', client_id: null, created_at: 't', read_at: null, chapter_id: 'k', spoiler: false }

  it('are named chapter.message.*, never message.*', () => {
    expect(toRealtimeEvent('chapter.message.new', row)).toMatchObject({ type: 'chapter.message.new', message: { chapterId: 'k' } })
    expect(toRealtimeEvent('chapter.message.reaction', { message_id: 'm', conversation_id: 'g', account_id: 'a', emoji: '❤️', chapter_id: 'k' })).toMatchObject({
      type: 'chapter.message.reaction',
      chapterId: 'k',
      emoji: '❤️',
    })
    expect(toRealtimeEvent('chapter.message.read', { conversation_id: 'g', chapter_id: 'k', reader_id: 'a', up_to: 't', read_at: 't' })).toMatchObject({ type: 'chapter.message.read', chapterId: 'k' })
    expect(toRealtimeEvent('buddy_read.changed', { buddy_read_id: 'r', conversation_id: 'g' })).toEqual({ type: 'buddy_read.changed', buddyReadId: 'r', conversationId: 'g' })
  })

  it('drop what is no chapter event', () => {
    expect(toRealtimeEvent('chapter.message.new', { ...row, chapter_id: null })).toBeNull()
    expect(toRealtimeEvent('chapter.message.read', { conversation_id: 'g', reader_id: 'a', up_to: 't', read_at: 't' })).toBeNull()
    expect(toRealtimeEvent('buddy_read.changed', { conversation_id: 'g' })).toBeNull()
  })
})
