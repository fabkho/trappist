import { defineStore } from 'pinia'
import { createConnections } from '~/data/connections'
import {
  createInbox,
  groupPreview,
  messagePreview,
  type Inbox,
  type InboxConversation,
  type InboxGroup,
  type InboxInvitation,
  type InboxRequest,
} from '~/data/inbox'
import { createFeed } from '~/data/feed'
import { createChatList } from '~/data/chatList'
import { byPinnedLatest } from '~/data/chatListPure'
import { useChatStore } from '~/stores/chat'
import { firstName, GROUP_UNREAD_CAP, type GroupLastMessage } from '~/data/groups'
import { createMatching, type Reason } from '~/data/matching'
import { createMembers, type MemberProfile } from '~/data/members'
import type { RealtimeEvent } from '~/data/realtime'
import { inbox as copy } from '~/copy/inbox'
import { createReadGate } from '~/utils/readGate'

/** A live `message.new`'s message. */
type RealtimeMessage = Extract<RealtimeEvent, { type: 'message.new' }>['message']

export type InboxStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * A conversation the accept has just opened: the database creates it a moment
 * after the answer, so until the inbox is read again it has no id to open.
 */
export type ShownConversation = InboxConversation & { pending?: boolean }

/** One of „Vielleicht passt ihr zusammen“: the reasons, and her profile for her name, face and books. */
export type SuggestedMember = { memberId: string; reasons: Reason[]; profile: MemberProfile }

/** How often the inbox / the tab dot are read again while no live channel feeds them. */
const POLL_MS = 15_000

/**
 * How long „Vielleicht passt ihr zusammen“ and „Was euch verbindet“ are good for before a visit reads them again
 * (r10): both compare her with every member in the database, the most expensive reads the app has, and they change
 * slowly. Who she already knows leaves the shelf at once anyway (the page filters by her lists).
 */
export const SUGGESTIONS_FRESH_MS = 5 * 60_000

/**
 * The Inbox tab (SPEC.md §4.4, #15): conversations by last activity, requests
 * both ways, and the counts behind the tab bar's dot. Kept across tab switches;
 * a different member on this device starts from nothing (`open`).
 *
 * Read before it is opened: the signed-in shell calls `preload` once it is idle
 * (`composables/usePreloadFriends.ts`), so the first visit finds the data here
 * and every later one shows it at once and reads again quietly (`open`). A
 * skeleton shows only while there is nothing yet.
 *
 * Answers are optimistic: the row moves the moment she taps and comes back,
 * with the data layer's sentence, when the database refuses. Live updates:
 * `applyEvent(event)` takes the events of `data/realtime.ts` and `resync()` is
 * what a reconnect calls; the tab bar feeds both from the realtime store
 * (`components/shell/ShellTabBar.vue`). `follow()` keeps the owner and reads the
 * counts; while the live channel runs, its `resync` is the read on a return to the
 * foreground and the slow poll is off.
 */
export const useInboxStore = defineStore('inbox', () => {
  const ownerId = ref<string | null>(null)
  const conversations = ref<ShownConversation[]>([])
  const incoming = ref<InboxRequest[]>([])
  const outgoing = ref<InboxRequest[]>([])
  const status = ref<InboxStatus>('idle')
  /** The data layer's sentence when the last load failed; what is already here stays shown. */
  const error = ref<string | null>(null)
  /** The sentence for an answer the database refused. */
  const actionError = ref<string | null>(null)
  /** A request whose withdraw is being confirmed. */
  const confirmingWithdraw = ref<string | null>(null)

  /** The dot's counts. Filled by the inbox itself and, when it is not open, by the summary. */
  const unreadTotal = ref(0)
  const incomingTotal = ref(0)
  /** A call's group she is invited to and has not answered: the rows beside the requests, and a dot like a request's. */
  const invitations = ref<InboxInvitation[]>([])
  const invitationTotal = ref(0)
  const hasNews = computed(() => unreadTotal.value > 0 || incomingTotal.value > 0 || invitationTotal.value > 0)

  /**
   * First names by member id, learnt from the rows (a group's two faces, its last line's people) and from the groups she
   * opens (`learnNames`): a live line in a group is worded „Mira: …“ from here, and a sender not known yet makes the list
   * read again instead of showing a wrong name.
   */
  const names = new Map<string, string>()
  function learnNames(members: ReadonlyArray<{ id: string; name: string }>) {
    for (const member of members) names.set(member.id, firstName(member.name))
  }

  /** The list she sees: every group and every visible 1:1; a hidden 1:1 stays for search and contact exclusion. */
  const visibleConversations = computed(() =>
    ordered(conversations.value.filter((c) => c.kind === 'group' || !c.hidden)),
  )

  const isEmpty = computed(
    () => !visibleConversations.value.length && !incoming.value.length && !outgoing.value.length && !invitations.value.length,
  )

  /**
   * The list in its one order (`data/inbox.ts`): by the latest message, newest
   * first, chats without a message below all of them. Every path that changes the
   * list goes through here, so the order is one rule and not the database's alone.
   */
  function ordered(rows: ShownConversation[]): ShownConversation[] {
    return [...rows].sort(byPinnedLatest)
  }

  /** Answers in flight: a read that returns meanwhile must not undo the optimistic state. */
  let inFlight = 0
  let loadSeq = 0
  let summarySeq = 0
  /** The read that is on its way, so a second caller waits for it instead of starting another. */
  let reading: Promise<void> | null = null

  function api() {
    const client = useBackend()
    return client
      ? {
          inbox: createInbox(client),
          chatList: createChatList(client),
          connections: createConnections(client),
          matching: createMatching(client),
          members: createMembers(client),
        }
      : null
  }

  function reset() {
    conversations.value = []
    incoming.value = []
    outgoing.value = []
    status.value = 'idle'
    error.value = null
    actionError.value = null
    confirmingWithdraw.value = null
    unreadTotal.value = 0
    incomingTotal.value = 0
    invitations.value = []
    invitationTotal.value = 0
    suggestions.value = []
    shared.value = {}
    names.clear()
    inFlight = 0
    reading = null
    loadSeq++
    summarySeq++
    suggestionsSeq++
    suggestionsGate.forget()
    sharedGate.forget()
  }

  function adopt(data: Inbox) {
    for (const row of data.conversations) {
      if (row.kind !== 'group') continue
      learnNames(row.faces)
      const last = row.last
      if (last?.senderId && last.senderName) names.set(last.senderId, last.senderName)
      if (last?.actorId && last.actorName) names.set(last.actorId, last.actorName)
      if (last?.subjectId && last.subjectName) names.set(last.subjectId, last.subjectName)
    }
    conversations.value = ordered(data.conversations)
    incoming.value = data.incoming
    outgoing.value = data.outgoing
    unreadTotal.value = data.unreadTotal
    incomingTotal.value = data.incoming.length
    invitations.value = data.invitations
    invitationTotal.value = data.invitations.length
  }

  /** The Inbox opens: another member than last time starts from nothing. Shows what is here, reads again. */
  async function open(memberId: string) {
    if (ownerId.value !== memberId) {
      reset()
      ownerId.value = memberId
    }
    // A read already on its way (the preload) is the one she waits for.
    if (status.value === 'loading' && reading) {
      await reading
      if (status.value === 'ready') return
    }
    await load()
  }

  /**
   * Reads Friends before she taps the tab (the signed-in shell calls it once it is
   * idle): the inbox, then what the screen shows beside it — „Vielleicht passt ihr
   * zusammen“ and what connects her with the first request. Only when nothing was
   * read yet; what is here stays and `open` reads it again quietly, so the tab
   * shows no skeleton unless she was faster than the read.
   */
  async function preload(memberId: string) {
    if (ownerId.value !== memberId) {
      reset()
      ownerId.value = memberId
    }
    // Read once: the tab bar comes back after every chat and post, and Friends reads again itself when opened (r10).
    if (status.value === 'ready') return
    if (status.value === 'idle' || status.value === 'error') await load()
    else if (reading) await reading
    if (ownerId.value !== memberId || status.value !== 'ready') return
    const first = incoming.value[0]
    await Promise.all([loadSuggestions(), first ? loadShared(first.memberId) : undefined])
  }

  /** Read the inbox. Quiet while there is something to show: no skeleton, no flash. */
  function load(): Promise<void> {
    const read = readInbox()
    reading = read
    void read.finally(() => {
      if (reading === read) reading = null
    })
    return read
  }

  async function readInbox() {
    const data = api()
    if (!data) {
      status.value = 'error'
      error.value = copy.loadFailed
      return
    }
    if (status.value !== 'ready') status.value = 'loading'
    const seq = ++loadSeq
    const result = await data.inbox.inbox()
    // An answer is on its way, or a newer read started: this one is already stale.
    if (seq !== loadSeq || inFlight > 0) return
    if (result.error !== null) {
      // What is already here stays shown; only an empty screen has to say it failed.
      const shown = status.value === 'ready' || !isEmpty.value
      status.value = shown ? 'ready' : 'error'
      error.value = shown ? null : result.error
      return
    }
    error.value = null
    adopt(result.data)
    status.value = 'ready'
  }

  /** Just the counts, for the tab dot while the Inbox is not on screen. */
  async function refreshSummary() {
    const data = api()
    if (!data || inFlight > 0) return
    const seq = ++summarySeq
    const result = await data.inbox.summary()
    // A newer read of the counts started meanwhile: this one is older than what it would overwrite.
    if (seq !== summarySeq || result.error !== null || inFlight > 0) return
    unreadTotal.value = result.data.unreadTotal
    incomingTotal.value = result.data.incomingRequests
    invitationTotal.value = result.data.openInvitations
  }

  // ---------------------------------------- what you share, who might fit

  /**
   * „Vielleicht passt ihr zusammen“ (docs/matching/decision.md): up to six,
   * best first, each with her profile (name, face, the books for her cover).
   * The database leaves out whom she knows; one whose profile cannot be read
   * is left out too. Kept across visits, read again quietly once older than
   * `SUGGESTIONS_FRESH_MS` (r10: the most expensive read the app has).
   */
  const suggestions = ref<SuggestedMember[]>([])
  /** „Was euch verbindet“ per member, as the database said it; null: nothing to say about her. */
  const shared = ref<Record<string, Reason[] | null>>({})
  let suggestionsSeq = 0
  const suggestionsGate = createReadGate(SUGGESTIONS_FRESH_MS)
  const sharedGate = createReadGate(SUGGESTIONS_FRESH_MS)

  /** Read again only when the last read is older than `SUGGESTIONS_FRESH_MS` (or `force`); callers at once share one read. */
  function loadSuggestions({ force = false }: { force?: boolean } = {}): Promise<void> {
    return suggestionsGate.run('', readSuggestions, { force })
  }

  async function readSuggestions(): Promise<boolean> {
    const data = api()
    if (!data) return false
    const seq = ++suggestionsSeq
    const result = await data.matching.suggestions()
    if (result.error !== null || seq !== suggestionsSeq) return false
    // The shelf shows her name, face and books, never her links (and she is nobody she is connected with).
    const profiles = await Promise.all(result.data.map((one) => data.members.getMemberProfile(one.memberId, { handles: false })))
    if (seq !== suggestionsSeq) return false
    suggestions.value = result.data.flatMap((one, index) => {
      const profile = profiles[index]
      return profile && profile.error === null ? [{ ...one, profile: profile.data }] : []
    })
    return true
  }

  /** What she shares with one member (a request's card); kept, read again once older than `SUGGESTIONS_FRESH_MS`. */
  function loadShared(memberId: string): Promise<void> {
    return sharedGate.run(memberId, async () => {
      const data = api()
      if (!data) return false
      const owner = ownerId.value
      const result = await data.matching.sharedWith(memberId)
      if (result.error !== null || owner !== ownerId.value) return false
      shared.value = { ...shared.value, [memberId]: result.data }
      return true
    })
  }

  // ------------------------------------------------------------- answering

  /** "Annehmen": the request becomes a conversation at once. */
  async function accept(connectionId: string): Promise<void> {
    const index = incoming.value.findIndex((r) => r.connectionId === connectionId)
    const request = incoming.value[index]
    const data = api()
    if (!request || !data) return
    actionError.value = null
    const before = { incoming: incoming.value, conversations: conversations.value, total: incomingTotal.value }

    incoming.value = incoming.value.filter((r) => r.connectionId !== connectionId)
    incomingTotal.value = incoming.value.length
    // Optimistic: the row enters the list through its order — pinned rows stay above it, it is the newest unpinned —
    // and the read that follows orders it by its real last message.
    conversations.value = ordered([
      {
        kind: 'direct',
        conversationId: '',
        memberId: request.memberId,
        name: request.name,
        avatarUrl: request.avatarUrl,
        lastMessage: {
          kind: 'system',
          preview: copy.conversations.justConnected,
          at: new Date().toISOString(),
          mine: false,
        },
        unread: 0,
        pinned: false,
        hidden: false,
        pending: true,
      },
      ...conversations.value,
    ])

    inFlight++
    const result = await data.connections.respond(connectionId, true)
    inFlight--
    if (result.error !== null) {
      incoming.value = before.incoming
      conversations.value = before.conversations
      incomingTotal.value = before.total
      actionError.value = result.error
      void load()
      return
    }
    await load()
  }

  /** "Ablehnen": the request is gone for her; nobody else is told. */
  async function decline(connectionId: string): Promise<void> {
    const request = incoming.value.find((r) => r.connectionId === connectionId)
    const data = api()
    if (!request || !data) return
    actionError.value = null
    const before = { incoming: incoming.value, total: incomingTotal.value }
    incoming.value = incoming.value.filter((r) => r.connectionId !== connectionId)
    incomingTotal.value = incoming.value.length

    inFlight++
    const result = await data.connections.respond(connectionId, false)
    inFlight--
    if (result.error !== null) {
      incoming.value = before.incoming
      incomingTotal.value = before.total
      actionError.value = result.error
      void load()
      return
    }
    await load()
  }

  function askWithdraw(connectionId: string) {
    confirmingWithdraw.value = connectionId
  }

  function keepRequest() {
    confirmingWithdraw.value = null
  }

  /** "Zurückziehen", confirmed. */
  async function withdraw(connectionId: string): Promise<void> {
    const data = api()
    if (!data || !outgoing.value.some((r) => r.connectionId === connectionId)) return
    actionError.value = null
    confirmingWithdraw.value = null
    const before = outgoing.value
    outgoing.value = outgoing.value.filter((r) => r.connectionId !== connectionId)

    inFlight++
    const result = await data.connections.withdraw(connectionId)
    inFlight--
    if (result.error !== null) {
      outgoing.value = before
      actionError.value = result.error
      void load()
      return
    }
    await load()
  }

  // ----------------------------------------------------------- pin, hide, delete

  /** A known row by its id; an optimistic accept row (`conversationId === ''`) is nobody the selection actions address. */
  function findConversation(conversationId: string): ShownConversation | undefined {
    if (!conversationId) return undefined
    return conversations.value.find((c) => c.conversationId === conversationId)
  }

  /** Replaces one row in place and puts the list in its one order. */
  function replaceRow(row: ShownConversation) {
    conversations.value = ordered(conversations.value.map((c) => (c.conversationId === row.conversationId ? row : c)))
  }

  /** Restores failed rows from their snapshots and the dot's share each had taken out; succeeded rows stay. */
  function restoreRows(snapshots: ShownConversation[], addBack: Map<string, number>) {
    for (const snapshot of snapshots) {
      const extra = addBack.get(snapshot.conversationId) ?? 0
      if (extra) unreadTotal.value += extra
    }
    const byId = new Map(snapshots.map((s) => [s.conversationId, s]))
    const next = conversations.value.map((c) => byId.get(c.conversationId) ?? c)
    for (const snapshot of snapshots) {
      if (!next.some((c) => c.conversationId === snapshot.conversationId)) next.push(snapshot)
    }
    conversations.value = ordered(next)
  }

  /** Hides a direct row optimistically; returns what it took out of the dot so a failure can put it back. */
  function applyDirectHide(row: InboxDirect): number {
    const taken = Math.min(unreadTotal.value, row.unread)
    unreadTotal.value = Math.max(0, unreadTotal.value - taken)
    replaceRow({ ...row, hidden: true, unread: 0 })
    return taken
  }

  /** Leaves a group optimistically (its row goes); returns what it took out of the dot. */
  function removeGroupRow(row: InboxGroup): number {
    const taken = row.muted ? 0 : Math.min(unreadTotal.value, row.unread)
    unreadTotal.value = Math.max(0, unreadTotal.value - taken)
    conversations.value = ordered(conversations.value.filter((c) => c.conversationId !== row.conversationId))
    return taken
  }

  /**
   * Pin or unpin one chat (a 1:1 or a group), optimistic: the row takes its place at once and comes back, in its old
   * place, when the database refuses. Resolves to the sentence on a refusal, else null.
   */
  async function setPinned(conversationId: string, pinned: boolean): Promise<string | null> {
    const data = api()
    const row = findConversation(conversationId)
    if (!row || !data) return null
    actionError.value = null
    const before = row
    replaceRow({ ...row, pinned })
    inFlight++
    const result = await data.chatList.setConversationPin(conversationId, pinned)
    inFlight--
    if (result.error !== null) {
      if (conversations.value.some((c) => c.conversationId === conversationId)) replaceRow(before)
      actionError.value = result.error
      return result.error
    }
    return null
  }

  /**
   * Pin or unpin many chats, per row: every row moves at once, failed rows come back from their own snapshots and
   * succeeded rows stay as they were set. Unknown ids and optimistic accept rows are ignored. First refusal returned.
   */
  async function setPinnedMany(ids: string[], pinned: boolean): Promise<string | null> {
    const data = api()
    if (!data) return null
    actionError.value = null
    const targets = ids
      .filter((id, index) => id && ids.indexOf(id) === index)
      .map((id) => findConversation(id))
      .filter((row): row is ShownConversation => !!row)
    if (!targets.length) return null
    const snapshots = new Map(targets.map((row) => [row.conversationId, row]))
    const targetIds = new Set(snapshots.keys())
    conversations.value = ordered(conversations.value.map((c) => (targetIds.has(c.conversationId) ? { ...c, pinned } : c)))
    inFlight++
    const results = await Promise.all(
      targets.map(async (row) => ({ id: row.conversationId, result: await data.chatList.setConversationPin(row.conversationId, pinned) })),
    )
    inFlight--
    const failed = new Map<string, ShownConversation>()
    let firstError: string | null = null
    for (const { id, result } of results) {
      if (result.error === null) continue
      firstError ??= result.error
      failed.set(id, snapshots.get(id)!)
    }
    if (failed.size) {
      conversations.value = ordered(conversations.value.map((c) => failed.get(c.conversationId) ?? c))
      actionError.value = firstError
    }
    return firstError
  }

  /**
   * Hide a 1:1 chat (optimistic: hidden, unread 0, its unread out of the dot), rolling back on refusal. A group cannot
   * be hidden, so a group id takes the delete path (leaving it).
   */
  async function hideChat(conversationId: string): Promise<string | null> {
    const data = api()
    const row = findConversation(conversationId)
    if (!row || !data) return null
    if (row.kind === 'group') return deleteChats([conversationId])
    actionError.value = null
    const before = row
    const taken = applyDirectHide(row)
    inFlight++
    const result = await data.chatList.hideConversation(conversationId)
    inFlight--
    if (result.error !== null) {
      restoreRows([before], new Map([[conversationId, taken]]))
      actionError.value = result.error
      return result.error
    }
    return null
  }

  /**
   * Show a hidden 1:1 chat again: optimistic, rolling back on refusal; on success the inbox is read again because its
   * unread count and the dot cannot be known from this call.
   */
  async function unhideChat(conversationId: string): Promise<string | null> {
    const data = api()
    const row = findConversation(conversationId)
    if (!row || !data || row.kind !== 'direct') return null
    actionError.value = null
    const before = row
    replaceRow({ ...row, hidden: false })
    inFlight++
    const result = await data.chatList.unhideConversation(conversationId)
    inFlight--
    if (result.error !== null) {
      if (conversations.value.some((c) => c.conversationId === conversationId)) replaceRow(before)
      actionError.value = result.error
      return result.error
    }
    await load()
    return null
  }

  /**
   * Delete (hide a 1:1, leave a group/community through the chat store's shared leave path), per row: every row goes at
   * once, failed rows come back from their own snapshots and succeeded rows stay gone. First refusal returned.
   */
  async function deleteChats(ids: string[]): Promise<string | null> {
    const data = api()
    if (!data) return null
    actionError.value = null
    const targets = ids
      .filter((id, index) => id && ids.indexOf(id) === index)
      .map((id) => findConversation(id))
      .filter((row): row is ShownConversation => !!row)
    if (!targets.length) return null
    const snapshots = new Map<string, ShownConversation>()
    const taken = new Map<string, number>()
    for (const row of targets) {
      snapshots.set(row.conversationId, row)
      taken.set(row.conversationId, row.kind === 'direct' ? applyDirectHide(row) : removeGroupRow(row))
    }
    const chats = useChatStore()
    inFlight++
    const results = await Promise.all(
      targets.map(async (row) => {
        if (row.kind === 'direct') {
          const result = await data.chatList.hideConversation(row.conversationId)
          return { id: row.conversationId, error: result.error }
        }
        return { id: row.conversationId, error: await chats.leaveGroup(row.conversationId) }
      }),
    )
    inFlight--
    const failed: ShownConversation[] = []
    const addBack = new Map<string, number>()
    let firstError: string | null = null
    for (const { id, error } of results) {
      if (error === null) continue
      firstError ??= error
      failed.push(snapshots.get(id)!)
      addBack.set(id, taken.get(id) ?? 0)
    }
    if (failed.length) {
      restoreRows(failed, addBack)
      actionError.value = firstError
    }
    return firstError
  }

  // ------------------------------------------------------------------ live

  /**
   * Read again from the tables: after a drop of the live channel or a return to the app. The whole inbox only while
   * Friends is on screen (`onInbox`); otherwise the counts for the dot, and Friends reads the rest when it opens.
   */
  function resync(onInbox = true) {
    void (status.value === 'idle' || !onInbox ? refreshSummary() : load())
  }

  /**
   * One live event from `data/realtime.ts`. A message patches its row and the
   * list takes its order again (its chat moves up, no read); everything the
   * store cannot know alone — a request arriving, an accept, a conversation it
   * has not listed — reads again.
   */
  function applyEvent(event: RealtimeEvent) {
    if (status.value !== 'ready') {
      void refreshSummary()
      return
    }
    if (event.type === 'inbox.changed') {
      void load()
      return
    }
    if (event.type === 'message.hidden') {
      // The Orga hid or showed a message: if it is the one a group's row shows as its last line, the row is read again.
      if (conversations.value.some((c) => c.conversationId === event.conversationId && c.kind === 'group')) void load()
      return
    }
    if (event.type === 'group.invitation') {
      // A call's group was opened for her (or the invitation lapsed): the rows beside the requests and the dot read again.
      void load()
      return
    }
    if (event.type === 'group.changed') {
      // Members, name, picture or roles changed, or she was taken out: the list (and its order) is read again.
      void load()
      return
    }
    if (event.type === 'conversation.state') {
      const row = conversations.value.find((c) => c.conversationId === event.conversationId)
      if (!row) {
        void load()
        return
      }
      if (row.kind === 'group') {
        // A group is never hidden: only its pin changes.
        replaceRow({ ...row, pinned: event.pinned })
        return
      }
      const wasHidden = row.hidden
      if (event.hidden) {
        // Turning hidden on: a visible row's unread leaves the dot and the row; a hidden row already had none.
        const taken = wasHidden ? 0 : Math.min(unreadTotal.value, row.unread)
        unreadTotal.value = Math.max(0, unreadTotal.value - taken)
        replaceRow({ ...row, pinned: event.pinned, hidden: true, unread: 0 })
        return
      }
      replaceRow({ ...row, pinned: event.pinned, hidden: false })
      // An unhide (from another device) carries no unread count: read the exact one and the dot.
      if (wasHidden) void load()
      return
    }
    if (event.type === 'message.read') {
      // Her own read, from another device: the count there drops.
      if (event.readerId !== ownerId.value) return
      const row = conversations.value.find((c) => c.conversationId === event.conversationId)
      if (!row || !row.unread) return
      // A hidden row contributed nothing to the dot.
      if (row.kind === 'direct' && row.hidden) {
        row.unread = 0
        return
      }
      // A muted group's count was never in the dot.
      if (!(row.kind === 'group' && row.muted)) unreadTotal.value = Math.max(0, unreadTotal.value - row.unread)
      row.unread = 0
      return
    }
    const message = event.message
    const index = conversations.value.findIndex((c) => c.conversationId === message.conversationId)
    if (index < 0) {
      void load()
      return
    }
    const mine = message.senderId === ownerId.value
    const row = conversations.value[index]!
    if (row.kind === 'group') {
      patchGroup(row, index, message)
      return
    }
    if (row.kind === 'direct' && row.hidden) {
      // A new message brings a hidden 1:1 back; its old unread count was hidden (0 here but possibly not in the
      // database), so do not count from 0 — read the list again instead.
      replaceRow({ ...row, hidden: false })
      void load()
      return
    }
    const next: ShownConversation = {
      ...row,
      lastMessage: {
        kind: message.kind,
        preview: messagePreview(message.kind, message.body, message.media?.kind ?? null, message.book),
        at: message.createdAt,
        mine,
      },
      unread: mine || message.kind === 'system' ? row.unread : row.unread + 1,
    }
    if (next.unread > row.unread) unreadTotal.value += 1
    conversations.value = ordered(conversations.value.map((chat, i) => (i === index ? next : chat)))
  }

  /**
   * A live message in a group: the row's last line, its order and its count. Somebody else's line is worded „Mira: …“
   * from the names the store knows; a sender or a system line's person it does not know yet makes the list read again
   * (once: the answer teaches the names), never a wrong name. A muted group counts in its row and not in the dot.
   */
  function patchGroup(row: InboxGroup, index: number, message: RealtimeMessage) {
    const me = ownerId.value
    const mine = message.senderId === me
    const system = message.kind === 'system'
    const known = (id: string | null) => id === null || id === me || names.has(id)
    if (!known(message.senderId) || (system && !(known(message.actorId) && known(message.subjectId)))) {
      void load()
      return
    }
    const name = (id: string | null) => (id === null ? null : (names.get(id) ?? null))
    const last: GroupLastMessage = {
      kind: message.kind,
      body: message.kind === 'text' || system ? message.body : null,
      mediaKind: message.media?.kind ?? null,
      book: message.book,
      at: message.createdAt,
      mine,
      senderId: message.senderId,
      senderName: name(message.senderId),
      actorId: message.actorId,
      actorName: name(message.actorId),
      subjectId: message.subjectId,
      subjectName: name(message.subjectId),
      hidden: message.hidden,
    }
    const unread = mine || system ? row.unread : Math.min(row.unread + 1, GROUP_UNREAD_CAP)
    const next: InboxGroup = {
      ...row,
      last,
      lastMessage: { kind: last.kind, preview: groupPreview(last, me, row.visibility), at: last.at, mine },
      unread,
    }
    if (unread > row.unread && !row.muted) unreadTotal.value += 1
    conversations.value = ordered(conversations.value.map((chat, i) => (i === index ? next : chat)))
  }

  /**
   * Her mute of a group, from the group's info sheet: the row's „stumm“ mark and the dot follow at once. A muted group's
   * count is in its row and not in the dot (`inbox_summary`), so muting takes its count out and sound on puts it back;
   * the next read of the list or the summary is exact again.
   */
  function setGroupMuted(conversationId: string, muted: boolean) {
    const index = conversations.value.findIndex((c) => c.conversationId === conversationId && c.kind === 'group')
    const row = conversations.value[index]
    if (!row || row.kind !== 'group' || row.muted === muted) return
    unreadTotal.value = Math.max(0, unreadTotal.value + (muted ? -row.unread : row.unread))
    conversations.value = conversations.value.map((c, i) => (i === index ? { ...row, muted } : c))
  }

  // ------------------------------------------------- reading again, for now

  let timer: ReturnType<typeof setInterval> | undefined
  let stopFocus: (() => void) | null = null

  /**
   * Keeps the dot (and an open Inbox) current without a live channel: a slow
   * poll and a read when the app returns to the foreground. Returns the stop.
   * `onInbox`: whether the Inbox itself is on screen, which reads the whole
   * inbox instead of just the counts.
   */
  function follow(
    memberId: string,
    onInbox: () => boolean,
    // With the live channel feeding `applyEvent`, the clock is not needed; it stays
    // available for a session without one.
    { poll = true }: { poll?: boolean } = {},
  ): () => void {
    if (ownerId.value !== memberId) {
      reset()
      ownerId.value = memberId
    }
    const tick = () => void (onInbox() ? load() : refreshSummary())
    stopFocus?.()
    void refreshSummary()
    clearInterval(timer)
    if (poll) timer = setInterval(tick, POLL_MS)
    // With the live channel the return to the foreground is its `resync` (stores/realtime.ts), once; reading here
    // too made one return two or three reads (`visibilitychange` and `focus` both fire, r10).
    if (!poll) return stop
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    stopFocus = () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
    return stop
  }

  function stop() {
    clearInterval(timer)
    timer = undefined
    stopFocus?.()
    stopFocus = null
  }

  // ------------------------------------------------- a call's group: the invitation

  /**
   * „Beitreten“ on an invitation's row: she is in at once (the database answers with the conversation, which the page
   * opens). The row goes first; a refusal brings it back with the sentence.
   */
  async function joinInvitation(postId: string): Promise<string | null> {
    const client = useBackend()
    const row = invitations.value.find((i) => i.postId === postId)
    if (!client || !row) return null
    actionError.value = null
    const before = { rows: invitations.value, total: invitationTotal.value }
    invitations.value = invitations.value.filter((i) => i.postId !== postId)
    invitationTotal.value = invitations.value.length
    inFlight++
    const result = await createFeed(client).joinBuddyGroup(postId)
    inFlight--
    if (result.error !== null) {
      invitations.value = before.rows
      invitationTotal.value = before.total
      actionError.value = result.error
      void load()
      return null
    }
    void load()
    return result.data
  }

  /** „Nicht jetzt“: the row and its dot go; the button on the call stays. */
  async function dismissInvitation(postId: string): Promise<void> {
    const client = useBackend()
    if (!client || !invitations.value.some((i) => i.postId === postId)) return
    actionError.value = null
    const before = { rows: invitations.value, total: invitationTotal.value }
    invitations.value = invitations.value.filter((i) => i.postId !== postId)
    invitationTotal.value = invitations.value.length
    inFlight++
    const result = await createFeed(client).dismissBuddyGroupInvite(postId)
    inFlight--
    if (result.error !== null) {
      invitations.value = before.rows
      invitationTotal.value = before.total
      actionError.value = result.error
    }
  }

  return {
    ownerId,
    invitations,
    invitationTotal,
    joinInvitation,
    dismissInvitation,
    conversations,
    visibleConversations,
    incoming,
    outgoing,
    status,
    error,
    actionError,
    confirmingWithdraw,
    unreadTotal,
    incomingTotal,
    hasNews,
    isEmpty,
    suggestions,
    shared,
    open,
    preload,
    load,
    refreshSummary,
    loadSuggestions,
    loadShared,
    accept,
    decline,
    askWithdraw,
    keepRequest,
    withdraw,
    applyEvent,
    setGroupMuted,
    learnNames,
    setPinned,
    setPinnedMany,
    hideChat,
    unhideChat,
    deleteChats,
    resync,
    follow,
    stop,
  }
})
