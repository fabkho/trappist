import { defineStore } from 'pinia'
import type { ChapterPlan } from '#layers/chat/app/types/adapter'
import { chapterOpen as isOpen } from '#layers/chat/app/utils/veil'
import { createPeeks } from '#layers/chat/app/utils/veil'
import { createChat, newClientId } from '~/data/chat'
import { createBuddyReads, peekKey, type BuddyRead, type BuddyReadSummary } from '~/data/buddyReads'
import type { BookDraftBook } from '~/data/bookMoment'
import { translateProfileError } from '~/data/profile'
import { createReadGate } from '~/utils/readGate'
import { useRealtimeStore } from '~/stores/realtime'
import { useSessionStore } from '~/stores/session'

/**
 * A group's buddy reads (docs/plans/groups.md, „Buddy reads“): what the pill, the buddy read's screen and the group info show,
 * and her marker. The reads are the database's (`group_buddy_reads`, `buddy_read`); the veil is the layer's rule (`veil.ts`),
 * applied here and in `useBuddyRead`. Comments are the chat store's (`stores/chat.ts`, a thread per chapter); this store only keeps
 * their counts honest: numbers, never a comment's words. Her peeks (a veiled chapter she opened anyway) are on this device.
 *
 * Every read costs the shared database, so a list or a screen read a few seconds ago is not read again (`readGate`); a live
 * `buddy_read.changed` or a refusal makes the next one read.
 */

/** How long a list or a screen is good for before an open reads it again. */
const FRESH_MS = 10_000

export const useBuddyReadStore = defineStore('buddyRead', () => {
  const session = useSessionStore()
  const live = useRealtimeStore()

  /** A group's reads, active first (`group_buddy_reads`), by conversation. */
  const lists = reactive<Record<string, BuddyReadSummary[]>>({})
  /** One read's screen, by id. */
  const reads = reactive<Record<string, BuddyRead>>({})
  /** What the screen last said when it could not be read, by id. */
  const failures = reactive<Record<string, string>>({})
  /** Bumped when a peek is added, so rows that follow the device's storage follow. */
  const peekTick = ref(0)
  const gate = createReadGate(FRESH_MS)

  const me = computed(() => session.user?.id ?? null)

  function api() {
    const client = useBackend()
    return client ? { reads: createBuddyReads(client), chat: createChat(client) } : null
  }

  // ------------------------------------------------------------------ peeks

  function peeks() {
    const id = me.value
    if (!id || !import.meta.client) return null
    return createPeeks({ get: (k) => window.localStorage.getItem(k), set: (k, v) => window.localStorage.setItem(k, v) }, peekKey(id))
  }

  /** She opened this veiled chapter anyway (the confirm): remembered on this device, her marker does not move. */
  function peek(chapterId: string) {
    peeks()?.add(chapterId)
    peekTick.value++
    void fillTitle(chapterId)
  }

  /**
   * A chapter ahead of her marker comes without its custom title (`buddy_read`: the title would spoil, and it would travel to every
   * phone). She opens it anyway, or she did before on this device: the title is asked for, that one, and set where the screen reads it.
   */
  async function fillTitle(chapterId: string) {
    if (readOfChapter(chapterId)?.chapters.find((c) => c.id === chapterId)?.title) return
    const repo = api()
    if (!repo) return
    const result = await repo.reads.chapterTitle(chapterId)
    const chapter = readOfChapter(chapterId)?.chapters.find((c) => c.id === chapterId)
    if (chapter && result.error === null && result.data) chapter.title = result.data
  }
  const peeked = (chapterId: string): boolean => {
    peekTick.value
    return peeks()?.has(chapterId) ?? false
  }

  /** The chapter's thread is open to her: up to her marker, the whole book once she is through, or peeked at. False while its read is not loaded. */
  function chapterOpen(chapterId: string): boolean {
    for (const read of Object.values(reads)) {
      const chapter = read.chapters.find((c) => c.id === chapterId)
      if (!chapter) continue
      const last = read.chapters.filter((c) => c.kind === 'chapter').length
      return isOpen(chapter, read.readThrough, last, peeked(chapterId))
    }
    return false
  }

  /** A chapter and its read, once the read is loaded (a card that points at a chapter says its number). */
  function chapterOf(chapterId: string): { read: BuddyRead; chapter: BuddyRead['chapters'][number] } | null {
    const read = readOfChapter(chapterId)
    const chapter = read?.chapters.find((c) => c.id === chapterId)
    return read && chapter ? { read, chapter } : null
  }

  /** Reads every buddy read of the group that is not loaded yet, so the chapters a card names can be found (at most a few). */
  async function loadReadsOf(conversationId: string): Promise<void> {
    await loadList(conversationId)
    await Promise.all((lists[conversationId] ?? []).filter((r) => !reads[r.id]).map((r) => load(r.id)))
  }

  /** The read a chapter belongs to, once loaded. */
  function readOfChapter(chapterId: string): BuddyRead | null {
    return Object.values(reads).find((r) => r.chapters.some((c) => c.id === chapterId)) ?? null
  }

  // ------------------------------------------------------------------ reads

  /** The group's buddy reads for the pill and the group info; what is cached stays until the answer is there. */
  async function loadList(conversationId: string, options: { force?: boolean } = {}): Promise<string | null> {
    listen()
    let sentence: string | null = null
    await gate.run(
      `list:${conversationId}`,
      async () => {
        const repo = api()
        if (!repo) return false
        const result = await repo.reads.list(conversationId)
        if (result.error !== null) {
          sentence = result.error
          return false
        }
        lists[conversationId] = result.data
        return true
      },
      options,
    )
    return sentence
  }

  /** One buddy read's screen. Resolves to the sentence when it could not be read (not in the group, gone). */
  async function load(id: string, options: { force?: boolean } = {}): Promise<string | null> {
    listen()
    let sentence: string | null = null
    await gate.run(
      `read:${id}`,
      async () => {
        const repo = api()
        if (!repo) {
          sentence = translateProfileError('')
          return false
        }
        const result = await repo.reads.get(id)
        if (result.error !== null) {
          sentence = result.error
          failures[id] = result.error
          return false
        }
        delete failures[id]
        reads[id] = result.data
        // What she opened anyway before keeps its title on this device's screen.
        for (const chapter of result.data.chapters) if (!chapter.title && chapter.kind === 'chapter' && peeked(chapter.id)) void fillTitle(chapter.id)
        return true
      },
      options,
    )
    return sentence
  }

  /** The group's active reads, newest last, as the pill lists them. */
  const activeOf = (conversationId: string): BuddyReadSummary[] => (lists[conversationId] ?? []).filter((r) => r.status === 'active')

  /** New comments over her open chapters in the group's active reads: a number for the pill. */
  const newCommentsOf = (conversationId: string): number => activeOf(conversationId).reduce((sum, r) => sum + r.unread, 0)

  // --------------------------------------------------------------- her marker

  /** „Sichern“ in „Wie weit bist du?“, or „Kapitel n gelesen“: shown at once, put back when the database refuses. Resolves to the sentence. */
  async function setMarker(id: string, readThrough: number): Promise<string | null> {
    const repo = api()
    const read = reads[id]
    if (!repo || !read) return translateProfileError('')
    const before = read.readThrough
    read.readThrough = readThrough
    const result = await repo.reads.setMark(id, readThrough)
    if (result.error !== null) {
      read.readThrough = before
      return result.error
    }
    // The faces move with her marker, and what she may now read has counts of its own.
    gate.forget(`list:${read.conversationId}`)
    void load(id, { force: true })
    void loadList(read.conversationId, { force: true })
    return null
  }

  /** She read a chapter's thread to the end: its news is no news any more. The pill follows with the next read. */
  function noteRead(chapterId: string) {
    const read = readOfChapter(chapterId)
    const chapter = read?.chapters.find((c) => c.id === chapterId)
    if (!read || !chapter || chapter.unread === 0) return
    const summary = lists[read.conversationId]?.find((r) => r.id === read.id)
    if (summary) summary.unread = Math.max(0, summary.unread - chapter.unread)
    chapter.unread = 0
  }

  // ---------------------------------------------------------- admins' calls

  /** Runs an admin's call and reads what changed; resolves to the sentence when the database said no. */
  async function manage(id: string, call: (reads: NonNullable<ReturnType<typeof api>>['reads']) => Promise<{ error: string | null }>): Promise<string | null> {
    const repo = api()
    if (!repo) return translateProfileError('')
    const result = await call(repo.reads)
    if (result.error !== null) return result.error
    await load(id, { force: true })
    const conversation = reads[id]?.conversationId
    if (conversation) void loadList(conversation, { force: true })
    return null
  }

  /** „Einteilen“: the plan as the database divides it (only while no chapter has comments). */
  const divide = (id: string, plan: ChapterPlan) => manage(id, (r) => r.setChapters(id, plan))
  const renameChapter = (id: string, chapterId: string, title: string) => manage(id, (r) => r.rename(chapterId, title))
  /** „Kapitel hinzufügen“ at the end, or „Kapitel einfügen“ in front of the chapter `before` with a `title` (D26). */
  const addChapter = (id: string, title: string | null = null, before: string | null = null) => manage(id, (r) => r.addChapter(id, title, before))
  const removeChapter = (id: string, chapterId: string) => manage(id, (r) => r.removeChapter(chapterId))
  /** „Buddy-Read abschließen“, „Archivieren“ and either taken back. */
  const finish = (id: string) => manage(id, (r) => r.finish(id))
  const archive = (id: string) => manage(id, (r) => r.archive(id))
  const reopen = (id: string) => manage(id, (r) => r.reopen(id))

  /**
   * „Neuer Buddy-Read“ (admins): our server keeps the picked book's cover first (6 s at most, else the read has none), then the
   * read is made. `clientId` makes a retry find the same one. Resolves to its id, or the sentence.
   */
  async function start(conversationId: string, book: BookDraftBook, clientId: string = newClientId()): Promise<{ id: string; error: null } | { id: null; error: string }> {
    const repo = api()
    if (!repo) return { id: null, error: translateProfileError('') }
    const cover = book.source ? await repo.chat.keepCover(book.source) : null
    const result = await repo.reads.create(conversationId, { title: book.title.trim(), author: book.author.trim() || null, cover, isbn: book.isbn }, clientId)
    if (result.error !== null) return { id: null, error: result.error }
    void loadList(conversationId, { force: true })
    return { id: result.data, error: null }
  }

  // ------------------------------------------------------------------- live

  let listening = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  const stale = new Set<string>()

  /** A burst of events reads each list once, a moment later. */
  function refreshSoon(conversationId: string) {
    stale.add(conversationId)
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      for (const id of stale) {
        gate.forget(`list:${id}`)
        if (lists[id]) void loadList(id, { force: true })
      }
      stale.clear()
    }, 600)
  }

  function listen() {
    if (listening) return
    listening = true
    // Chapters, status or somebody's marker changed: the screen and the list read again.
    live.on('buddy_read.changed', ({ buddyReadId, conversationId }) => {
      gate.forget(`read:${buddyReadId}`)
      if (reads[buddyReadId]) void load(buddyReadId, { force: true })
      refreshSoon(conversationId)
    })
    // A comment of somebody else's: its chapter and the pill count one more, as numbers (the veil counts what she may read: next read).
    live.on('chapter.message.new', ({ message }) => {
      if (message.senderId === me.value || !message.chapterId) return
      const read = readOfChapter(message.chapterId)
      const chapter = read?.chapters.find((c) => c.id === message.chapterId)
      if (!read || !chapter) return refreshSoon(message.conversationId)
      chapter.count++
      chapter.unread++
      const summary = lists[read.conversationId]?.find((r) => r.id === read.id)
      if (summary && chapterOpen(chapter.id)) summary.unread++
    })
    // A return to the foreground reads nothing by itself (r10: the database's load): what may have been missed is read with the
    // next open, and the open screens follow `buddy_read.changed`. A resync only makes the cache stale.
    live.on('resync', () => gate.forget())
  }

  /** She left a group: nothing of its buddy reads stays. */
  function forgetGroup(conversationId: string) {
    delete lists[conversationId]
    for (const [id, read] of Object.entries(reads)) if (read.conversationId === conversationId) delete reads[id]
  }

  /** Another member on this device, or signed out. */
  function reset() {
    for (const key of Object.keys(lists)) delete lists[key]
    for (const key of Object.keys(reads)) delete reads[key]
    for (const key of Object.keys(failures)) delete failures[key]
    gate.forget()
    stale.clear()
  }

  return {
    lists,
    reads,
    failures,
    peekTick,
    peek,
    peeked,
    chapterOpen,
    readOfChapter,
    chapterOf,
    loadReadsOf,
    loadList,
    load,
    activeOf,
    newCommentsOf,
    setMarker,
    noteRead,
    divide,
    renameChapter,
    addChapter,
    removeChapter,
    finish,
    archive,
    reopen,
    start,
    forgetGroup,
    reset,
  }
})
