import type { SupabaseClient } from '@supabase/supabase-js'
import type { BuddyChapter, BuddyReadAdapter, BuddyReadData, ChapterPlan } from '#layers/chat/app/types/adapter'
import { createPeeks, type PeekStorage } from '#layers/chat/app/utils/veil'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, coverPublicUrl } from './profile'
import { translateChatError } from './chat'
import { toResult } from './groups'

/**
 * Buddy reads on the client (docs/plans/groups.md, „Buddy reads“; `20270509120000_buddy_reads.sql`): one book and its chapters
 * inside a group. What is here is the database's own (`buddy_read`, `group_buddy_reads`, the marker, the admins' calls) and
 * the adapter the chat layer's `useBuddyRead` is filled by. The comments themselves are the chat's (`createChat`: the
 * same functions with `p_chapter`); the veil is the layer's (`utils/veil.ts`). Framework-free like the rest of `app/data/`.
 */

// -------------------------------------------------------------------- types

/** A buddy read's book: the cover as our public URL (a path in the bucket `covers` in the database). */
export type BuddyBook = { title: string; author: string | null; cover: string | null; isbn: string | null; coverPath: string | null }

export type BuddyStatus = 'active' | 'finished' | 'archived'

/** The pill and the group info's rows (`group_buddy_reads`): counts and names only, never a comment's words. */
export type BuddyReadSummary = {
  id: string
  status: BuddyStatus
  book: BuddyBook
  sourceId: string | null
  /** Chapters without „Das ganze Buch“; 0 while the read is not divided. */
  chapterCount: number
  /** Hers: 0 is not started. */
  readThrough: number
  /** The title of the chapter her marker stands on („Kapitel 6“, „Prolog“); null when she has not started. */
  readThroughTitle: string | null
  /** New comments over her open chapters. */
  unread: number
  createdAt: string
  finishedAt: string | null
  archivedAt: string | null
}

/** A member's marker on a read, with the face the row draws (D19: a chapter, never a page). */
export type BuddyMark = { memberId: string; name: string; avatarUrl: string | null; readThrough: number }

/** A buddy read's screen (`buddy_read`). */
export type BuddyRead = Omit<BuddyReadData, 'book' | 'marks'> & {
  book: BuddyBook
  marks: BuddyMark[]
}

// ------------------------------------------------------------------- rows

type BookRow = { title?: string; author?: string | null; cover?: string | null; isbn?: string | null }

export type BuddySummaryRow = {
  id: string
  status: BuddyStatus
  book: BookRow
  source_post_id: string | null
  chapter_count: number
  read_through: number
  /** Absent from a database that has not got `20270512120000_buddy_custom_chapters.sql` yet. */
  read_through_title?: string | null
  unread: number
  created_at: string
  finished_at: string | null
  archived_at: string | null
}

export type BuddyReadRow = {
  id: string
  conversation_id: string
  status: BuddyStatus
  book: BookRow
  source_post_id: string | null
  chapters_from: 'count' | 'pages' | null
  created_at: string
  chapters: Array<{
    id: string
    position: number
    kind: 'chapter' | 'end'
    title: string | null
    pages: { start: number; end: number } | null
    count: number
    unread: number
  }>
  marks: Array<{ id: string; name: string; avatar_path: string | null; updated_at: string; read_through: number }>
  read_through: number
  can_manage: boolean
}

type Urls = { avatar: (path: string) => string; cover: (path: string) => string }

const toBook = (row: BookRow, urls: Urls): BuddyBook => ({
  title: row.title ?? '',
  author: row.author ?? null,
  cover: row.cover ? urls.cover(row.cover) : null,
  isbn: row.isbn ?? null,
  coverPath: row.cover ?? null,
})

/** `group_buddy_reads`' answer as the app's summaries (active first, as the database orders them). */
export function toBuddySummaries(rows: BuddySummaryRow[] | null, urls: Urls): BuddyReadSummary[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    status: row.status,
    book: toBook(row.book ?? {}, urls),
    sourceId: row.source_post_id,
    chapterCount: row.chapter_count,
    readThrough: row.read_through,
    // An older database does not name it: the position is the number then (nothing was inserted before the migration).
    readThroughTitle: row.read_through > 0 ? (row.read_through_title ?? `Kapitel ${row.read_through}`) : null,
    unread: row.unread,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    archivedAt: row.archived_at,
  }))
}

/** `buddy_read`'s answer as the app's `BuddyRead`. */
export function toBuddyRead(row: BuddyReadRow, urls: Urls): BuddyRead {
  const chapters: BuddyChapter[] = row.chapters.map((c) => ({
    id: c.id,
    position: c.position,
    kind: c.kind,
    // Null: the chapter is ahead of her marker and its title is a custom one (`buddy_read`); „“ says so, `chapterTitle` fills it.
    title: c.title ?? '',
    pages: c.pages ? [c.pages.start, c.pages.end] : null,
    count: c.count,
    unread: c.unread,
  }))
  return {
    id: row.id,
    conversationId: row.conversation_id,
    book: toBook(row.book ?? {}, urls),
    status: row.status,
    sourceId: row.source_post_id,
    chaptersFrom: row.chapters_from,
    createdAt: row.created_at,
    chapters,
    marks: row.marks.map((m) => ({ memberId: m.id, name: m.name, avatarUrl: m.avatar_path ? urls.avatar(m.avatar_path) : null, readThrough: m.read_through })),
    readThrough: row.read_through,
    canManage: row.can_manage,
  }
}

/** What `create_buddy_read` takes of the book: the cover as the path our server kept for it (`createChat().keepCover`). */
export type BuddyBookPayload = { title: string; author: string | null; cover: string | null; isbn: string | null }

/** The plan as `set_buddy_chapters`' arguments. */
export function chapterArgs(plan: ChapterPlan) {
  return plan.from === 'count'
    ? { p_from: 'count', p_count: plan.count ?? null, p_per: plan.per ?? 1, p_page_count: null }
    : { p_from: 'pages', p_count: null, p_per: plan.per ?? 50, p_page_count: plan.pageCount ?? null }
}

// ----------------------------------------------------------------- the calls

/** One buddy read's own calls. Resolve to a `Loaded` with the German sentence (`translateChatError`), like `createGroups`. */
export function createBuddyReads(client: SupabaseClient) {
  const urls: Urls = {
    avatar: (path) => avatarPublicUrl(client, path),
    cover: (path) => coverPublicUrl(client, path),
  }

  /** A call that answers nothing: null, or her sentence. */
  async function act(rpc: string, args: Record<string, unknown>): Promise<Loaded<null>> {
    const { error } = await client.rpc(rpc, args)
    if (error) return failed(translateChatError(error.code === '22P02' ? 'buddy_read_unavailable' : error.message))
    return loaded(null)
  }

  return {
    /** The group's buddy reads, active first (`group_buddy_reads`): the pill and the group info. */
    async list(conversationId: string): Promise<Loaded<BuddyReadSummary[]>> {
      const { data, error } = await client.rpc('group_buddy_reads', { p_conversation: conversationId })
      if (error) return failed(translateChatError(error.code === '22P02' ? 'group_unavailable' : error.message))
      return loaded(toBuddySummaries(data as BuddySummaryRow[] | null, urls))
    },

    /** One buddy read's screen (`buddy_read`): „Diesen Buddy-Read gibt es nicht mehr.“ when she is not in its group. */
    async get(id: string): Promise<Loaded<BuddyRead>> {
      const { data, error } = await client.rpc('buddy_read', { p_id: id })
      if (error) return failed(translateChatError(error.code === '22P02' ? 'buddy_read_unavailable' : error.message))
      if (!data) return failed(translateChatError('buddy_read_unavailable'))
      return loaded(toBuddyRead(data as BuddyReadRow, urls))
    },

    /** „Neuer Buddy-Read“ (admins): resolves to its id; idempotent on `clientId`. */
    async create(conversationId: string, book: BuddyBookPayload, clientId: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('create_buddy_read', { p_conversation: conversationId, p_book: book, p_client_id: clientId })
      if (error) return failed(translateChatError(error.message))
      if (typeof data !== 'string') return failed(translateChatError('buddy_read_unavailable'))
      return loaded(data)
    },

    /** „Einteilen“ (admins): resolves to how many chapters it made. */
    async setChapters(id: string, plan: ChapterPlan): Promise<Loaded<number>> {
      const { data, error } = await client.rpc('set_buddy_chapters', { p_buddy_read: id, ...chapterArgs(plan) })
      if (error) return failed(translateChatError(error.message))
      return loaded(typeof data === 'number' ? data : 0)
    },

    /** The title of one chapter she opens anyway (`buddy_chapter_title`): what `get` leaves out while it is ahead of her marker. */
    async chapterTitle(chapterId: string): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('buddy_chapter_title', { p_chapter: chapterId })
      if (error) return failed(translateChatError(error.code === '22P02' ? 'buddy_chapter_unavailable' : error.message))
      return loaded(typeof data === 'string' ? data : null)
    },

    rename: (chapterId: string, title: string) => act('rename_buddy_chapter', { p_chapter: chapterId, p_title: title }),
    /**
     * „Kapitel hinzufügen“ (at the end, a title optional) and „Kapitel einfügen“ (D26): `before` is the chapter the new one goes in
     * front of („Das ganze Buch“ is the end); its title is then required (the database says `buddy_chapters_invalid`).
     */
    addChapter: (id: string, title: string | null = null, before: string | null = null) =>
      act('add_buddy_chapter', { p_buddy_read: id, p_title: title, p_before: before }),
    removeChapter: (chapterId: string) => act('remove_buddy_chapter', { p_chapter: chapterId }),

    /** „Bis Kapitel n gelesen“: her own marker, 0 (not started) … the last chapter. */
    setMark: (id: string, readThrough: number) => act('set_buddy_mark', { p_buddy_read: id, p_read_through: readThrough }),

    /** Admins: „Buddy-Read abschließen“, „Archivieren“, and either one taken back. */
    finish: (id: string) => act('finish_buddy_read', { p_buddy_read: id }),
    archive: (id: string) => act('archive_buddy_read', { p_buddy_read: id }),
    reopen: (id: string) => act('reopen_buddy_read', { p_buddy_read: id }),
  }
}

export type BuddyReads = ReturnType<typeof createBuddyReads>

// ------------------------------------------------------------- the adapter

/** Where her peeks are kept on the device: one key per member. */
export const peekKey = (memberId: string) => `trappist.buddyPeeks.${memberId}`

/** The layer's `BuddyReadAdapter` over `createBuddyReads`; the peeks are device-local (`storage`). */
export function createBuddyReadAdapter(client: SupabaseClient, deps: { storage: PeekStorage; me: () => string | null }): BuddyReadAdapter {
  const reads = createBuddyReads(client)
  const peeks = {
    has: (chapterId: string) => {
      const me = deps.me()
      return me ? createPeeks(deps.storage, peekKey(me)).has(chapterId) : false
    },
    add: (chapterId: string) => {
      const me = deps.me()
      if (me) createPeeks(deps.storage, peekKey(me)).add(chapterId)
    },
  }
  return {
    async buddyRead(id) {
      const answer = await reads.get(id)
      if (answer.error !== null) return toResult(answer)
      const { marks, ...rest } = answer.data
      return { ok: true, value: { ...rest, marks: marks.map((m) => ({ memberId: m.memberId, readThrough: m.readThrough })) } }
    },
    async setMarker(id, readThrough) {
      const answer = await reads.setMark(id, readThrough)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    async setChapters(id, plan) {
      const answer = await reads.setChapters(id, plan)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    peeked: peeks,
  }
}
