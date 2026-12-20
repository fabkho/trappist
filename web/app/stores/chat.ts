import { defineStore } from 'pinia'
import {
  createChat,
  MESSAGE_MAX,
  newClientId,
  translateChatError,
  DELETED_MEMBER_NAME,
  type ConversationInfo,
  type DirectInfo,
  type MediaKind,
  type Message,
  type MessageKind,
  type Reaction,
  type ReactionEmoji,
} from '~/data/chat'
import { bookPreview, messageBookOf, messageBookPayload, messageBookProblem, type BookDraft, type MessageBook, type MessageBookPayload } from '~/data/bookMoment'
import { GROUP_PHOTO_MAX_EDGE, PhotoError, preparePhoto } from '~/data/chatPhoto'
import { VOICE_LIMITS, VOICE_MAX_MS } from '~/data/chatVoice'
import { createKlipy, customerIdFor, type GifFeed, type GifItem } from '~/data/klipy'
import { quoteName, quotePreview, type Quoted, type ReplyWords } from '#layers/ui/app/utils/chat/reply'
import { checkVoice, mimeOfPath, voiceMime, type VoiceMime } from '@fabkho/ui/pure/voice'
import { chat as chatCopy } from '~/copy/chat'
import { groups as groupsCopy } from '~/copy/groups'
import { safety as safetyCopy } from '~/copy/safety'
import { createInbox } from '~/data/inbox'
import { createChatList, type ChatList } from '~/data/chatList'
import { createGroups, type GroupInfo, type GroupMember } from '~/data/groups'
import { createMatching, type Reason } from '~/data/matching'
import { worthSigningAgain } from '~/data/media'
import { createMembers, type MemberProfile } from '~/data/members'
import { claimQueue, type TabQueue } from '~/data/queueOwnership'
import { createReadGate } from '~/utils/readGate'
import { coverPublicUrl, isRetryable, translateProfileError } from '~/data/profile'
import type { Loaded } from '~/data/result'
import {
  createSaveQueue,
  parseStoredQueue,
  UNEXPLAINED_ATTEMPTS,
  type JobOutcome,
  type QueueSnapshot,
} from '~/data/saveQueue'
import { compareCreated } from '#layers/ui/app/utils/chat/timeline'
import { insertMessage, laterCursor, readPoint, threadKey } from '#layers/chat/app/utils/thread'
import { mayLoadMedia, messageVeiled } from '#layers/chat/app/utils/veil'
import { useBuddyReadStore } from '~/stores/buddyRead'
import { usePushStore } from '~/stores/push'
import { useInboxStore } from '~/stores/inbox'
import { isMuted } from '~/utils/groupMute'
import { useRealtimeStore } from '~/stores/realtime'
import { useSessionStore } from '~/stores/session'

/** Who a conversation is with, for the chat's head (`companions`). */
export type Companion = { profile: MemberProfile | null; shared: Reason[] }

/** What she sends: a text, her number (`share_phone`), a picture already stored (`send_media`), or a book card (`send_book`). */
export type OutgoingKind = Extract<MessageKind, 'text' | 'phone_share' | 'media' | 'book'>

/**
 * A book card as a bubble draws it: the card (`MessageBook`) with the cover as a URL (`coverPublicUrl` of the stored
 * path), so a card of the Feed's and a card of the chat are drawn by the same components.
 */
export type ItemBook = Omit<MessageBook, 'cover'> & { cover: string | null }

/**
 * A picture on its way, as the queue keeps it: already in `chat-media` (a `path`), or a GIF
 * at KLIPY (its `url`, as KLIPY gave it); only the message is left to post.
 */
export type JobMedia =
  | { kind: 'image' | 'gif'; path: string; width: number; height: number }
  | { kind: 'gif'; url: string; width: number; height: number }
  | { kind: 'voice'; path: string; durationMs: number; peaks: number[] }

/**
 * A picture as a bubble draws it: `url` to show (a short-lived signed URL, or
 * the local preview while hers is on its way), null while it is being fetched;
 * `removed` when its sender deleted her account.
 */
export type ItemMedia = {
  kind: MediaKind
  url: string | null
  /**
   * The object in `chat-media` the picture is drawn from; null for a GIF's own address (KLIPY) and for a
   * message whose sender deleted her account. What a failed load is signed again by (`mediaFailed`).
   */
  path: string | null
  width: number
  height: number
  removed: boolean
  /** The picture could not be loaded and no new URL is coming (it is gone): the bubble says „nicht verfügbar“. */
  unavailable: boolean
  /** A voice message: what it plays for, its waveform (null: none) and the type it was recorded in. */
  durationMs: number | null
  peaks: number[] | null
  mime: VoiceMime | null
}

/**
 * One message on its way, as the save queue keeps it (in localStorage, so a
 * reload or a killed app sends it later). `clientId` goes with every try: a
 * retry after a lost answer is the same row on the server, never a second one.
 */
export type ChatJob = {
  conversationId: string
  kind: OutgoingKind
  /** The text, or for `phone_share` the number as it was when she tapped (shown until the row is back). */
  body: string
  clientId: string
  /** When she tapped, on the device's clock: where the bubble stands until the server's time replaces it. */
  createdAt: string
  /** `media`: the stored picture to post. */
  media?: JobMedia
  /** `book`: the card to post (its cover already our copy: kept before the job was queued), `body` her words. */
  book?: MessageBookPayload
  /** The message it answers (#r10): one of this conversation, or null. */
  replyTo?: string | null
  /** The chapter of a buddy read it is a comment on (G11), and its „Spoiler“ mark; absent in the chat (and in a line queued before chapters). */
  chapterId?: string | null
  spoiler?: boolean
}

/** A bubble as the thread draws it: a stored message, or one of hers on its way. */
export type ChatItem = {
  /** Stable across the optimistic bubble and the stored row: the client id (or the id of a system line). */
  key: string
  id: string | null
  senderId: string | null
  /** A group's system line: who did it and to whom (the page words it: „Mira hat dich hinzugefügt.“); null elsewhere. */
  actorId: string | null
  subjectId: string | null
  /** The Orga hid this group message (D7): blank for everybody but its author, who reads her words under the line. */
  hidden: boolean
  kind: MessageKind
  body: string
  createdAt: string
  readAt: string | null
  mine: boolean
  /** `sending`: queued or on its way; `failed`: did not go out (tap to try again). */
  delivery: 'sent' | 'sending' | 'failed'
  /** Why it failed: the database's sentence for a refusal, else null (the generic line). */
  error: string | null
  /** A photo, GIF or voice message; null for any other message. */
  media: ItemMedia | null
  /** A book card (`kind` `book`); null for any other message. */
  book: ItemBook | null
  /** The reactions on it, one entry per emoji (at most two people: the count is 2 only when both chose it). */
  reactions: ItemReaction[]
  /** Hers, if she reacted. */
  myReaction: ReactionEmoji | null
  /** The message it answers, as the quote inside the bubble draws it; null when it answers nothing. */
  quote: ItemQuote | null
  /** A comment marked „Spoiler“ in a chapter thread (G11). */
  spoiler: boolean
  /** The buddy read a `buddy_read_started` line names (its title is looked up); null elsewhere. */
  buddyReadId?: string | null
  /** Somebody else's spoiler comment she has not tapped: the bubble is the veil, its words and picture are not in the page. */
  veiled: boolean
}

/**
 * The message a bubble answers (#r10): a stripe, the name of who wrote it
 * ("Du" for her own) and what it said, on one or two lines.
 */
export type ItemQuote = {
  /** The original, to jump to it on a tap; null when it is gone: "Nachricht gelöscht". */
  id: string | null
  /** Her own message: the quote says "Du". */
  mine: boolean
  name: string
  preview: string
}

/** One emoji on a message, as its pill draws it. */
export type ItemReaction = { emoji: ReactionEmoji; count: number; mine: boolean; hers: boolean }

/**
 * A picture before it is stored: a photo being prepared and uploaded, a GIF
 * being copied by the function. Kept in memory only (a reload drops it: the
 * bytes are too big for the device's storage); once stored, the message joins
 * the queue like a text.
 */
type Upload = {
  conversationId: string
  /** The chapter it is a comment on (G11), null in the chat. */
  chapterId: string | null
  spoiler: boolean
  clientId: string
  kind: MediaKind
  createdAt: string
  /** Object URL of what she picked (or recorded), shown (played) in the bubble meanwhile. */
  preview: string | null
  width: number
  height: number
  /** A voice message: its length, waveform and type, for the bubble before the upload is done. */
  voice?: { durationMs: number; peaks: number[]; mime: VoiceMime }
  status: 'uploading' | 'failed'
  error: string | null
  /** Stores it (again, on a retry); resolves to the stored picture. */
  store: () => Promise<Loaded<JobMedia>>
  /** The message it answers (#r10), shown as a quote while it is on its way. */
  replyTo?: string | null
}

type Thread = {
  /** Stored messages, oldest first. */
  messages: Message[]
  /** There are older ones on the server. */
  hasMore: boolean
}

export type ChatStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

const UNAVAILABLE = translateChatError('message_conversation_unavailable')
/** She is not in the group (any more), or there is none: the database's `group_unavailable`. */
const GROUP_UNAVAILABLE = translateChatError('group_unavailable')
const SOMETHING_WRONG = translateProfileError('')
const OFFLINE = translateProfileError('failed to fetch')

/**
 * Where her unsent messages are kept. With Web Locks each tab has a key of its
 * own, `<this>.<tab id>`, and takes over the keys of closed tabs; without them
 * the single key is shared by all tabs, as it was. How and why:
 * `app/data/queueOwnership.ts`.
 */
const queueKey = (memberId: string) => `trappist.chatQueue.${memberId}`

/** How often a tab looks for the queue of a tab that is gone, besides when it comes online or back into view. */
const ORPHAN_SWEEP_MS = 10_000

/** How long the chat head's data (her profile, „Was euch verbindet“) is good for before an open reads it again (r10). */
const COMPANION_FRESH_MS = 5 * 60_000

/** How long a new bubble keeps its entrance class (longer than the Arrive motion). */
const FRESH_MS = 1_000

/**
 * One conversation (#16, #17) and everything she sends. Never waits on the
 * network for her own messages:
 *
 * - **Optimistic send.** A tap on send makes a `clientId`, puts the message in
 *   the chat's save queue (`data/saveQueue.ts`, the wizard's) and shows it at
 *   once, `sending`. The queue sends in order, one at a time; no connection is
 *   waited out (1 s, 2 s, 4 s … 30 s, at once when the device is back online),
 *   an unexplained failure is tried five times, a refusal leaves the line. The
 *   stored row replaces the bubble by `clientId` — from the send's answer or
 *   from the live `message.new`, whichever comes first — so a retry after a lost
 *   answer never shows twice. A bubble whose last try failed while the device
 *   is online, or that was refused, reads `failed`; a tap sends it again.
 * - **Live.** The session's one channel (`stores/realtime.ts`): `message.new`
 *   adds hers (with the Arrive motion) and confirms her own, `message.read`
 *   marks her bubbles read, `resync` catches up from the table
 *   (`messagesSince` the newest she has).
 * - **Read.** While the conversation is on screen and visible (`setVisible`),
 *   the other member's unread messages are marked read.
 *
 * Threads stay cached for the session, so going back to a chat shows it at
 * once and only catches up.
 */
export const useChatStore = defineStore('chat', () => {
  const session = useSessionStore()
  const live = useRealtimeStore()

  // ------------------------------------------------------------------ state

  const conversationId = ref<string | null>(null)
  /**
   * The chapter of a buddy read the open thread is (G11): the chat page in chapter mode. Null: the conversation's own
   * thread. Threads, reactions, drafts and her read cursor are kept under `threadKey(conversation, chapter)`, the head
   * (`infos`) and the queue's conversation under the conversation alone.
   */
  const chapterId = ref<string | null>(null)
  const status = ref<ChatStatus>('idle')
  /** The sentence for `unavailable` / `error`. */
  const error = ref<string | null>(null)
  const infos = reactive<Record<string, ConversationInfo>>({})
  const threads = reactive<Record<string, Thread>>({})
  const olderStatus = ref<'idle' | 'loading' | 'error'>('idle')
  /** What she has typed per conversation and not sent yet. */
  const drafts = reactive<Record<string, string>>({})
  /** Bubbles that came in just now and play their entrance (by key). */
  const fresh = reactive(new Set<string>())

  /** The message she is answering in the open conversation: the quote above the field. */
  const replyingTo = ref<ChatItem | null>(null)

  /**
   * The originals of answers that are not in the page she has loaded (an old
   * message, answered much later): fetched one by one, kept for the session.
   * `null` in here is a message that is gone — the quote says "Nachricht gelöscht".
   */
  const quoted = reactive<Record<string, Message | null>>({})
  /** The ones a fetch is out for, so nothing is asked twice. */
  let quoting = new Set<string>()

  const owner = ref<string | null>(null)
  const queueState = ref<QueueSnapshot<ChatJob> | null>(null)
  let queue: ReturnType<typeof createSaveQueue<ChatJob>> | null = null
  /** This tab's claim on its own queue key (null: no Web Locks, the shared key is used). */
  let tabQueue: TabQueue | null = null
  /** Settles once `attach` has made the queue (claiming the key is asynchronous). */
  let ready: Promise<void> = Promise.resolve()
  let attachment = 0

  /** Pictures on their way to storage, by client id. */
  const uploads = reactive<Record<string, Upload>>({})
  /** Signed URLs of the pictures she has seen, by path, with when they were made. */
  const mediaUrls = reactive<Record<string, { url: string; at: number }>>({})
  /** Her own picture as she picked it, by client id: shown until the stored one's URL is there. */
  const localPreviews = reactive<Record<string, string>>({})

  /**
   * Who each conversation is with, for the chat's head, by member: her profile (her town, her
   * books for the cover) and what the two share (`shared_with()`; none asked for the host).
   * Kept across visits, so a chat opened again stands in its final shape at once.
   */
  const companions = reactive<Record<string, Companion>>({})
  /** A companion read less than `COMPANION_FRESH_MS` ago is not read again on the next open (r10). */
  const companionGate = createReadGate(COMPANION_FRESH_MS)

  /**
   * The reactions per conversation: message id → member id → emoji. Read with the thread,
   * kept live by `message.reaction`, changed at once by her own `react`.
   */
  const reactionsBy = reactive<Record<string, Record<string, Record<string, ReactionEmoji>>>>({})

  /** Her stored number (E.164): `undefined` until asked, `null` when there is none. */
  const ownPhone = ref<string | null | undefined>(undefined)

  /**
   * How far the other member has read in each conversation (the newest
   * `message.read` from her): one of mine that reaches the thread only after
   * her read (a slow answer) is read all the same.
   */
  const herReads: Record<string, { upTo: string; readAt: string }> = {}

  /**
   * A group has no read mark per message, only her cursor on the server: how far she has told it she read, per group
   * (`readPoint` says where it moves next), kept across opens and moved by her other devices' `message.read`.
   */
  const groupMarked: Record<string, string | null> = {}

  /** The conversation is on screen and the page visible: what comes in is read. */
  const visible = ref(false)

  const me = computed(() => session.user?.id ?? null)
  const info = computed(() => (conversationId.value ? (infos[conversationId.value] ?? null) : null))
  /** The open conversation as a 1:1 (the head, her profile, the phone card are its) or as a group; the other is null. */
  const direct = computed<DirectInfo | null>(() => (info.value?.kind === 'direct' ? info.value : null))
  const group = computed<GroupInfo | null>(() => (info.value?.kind === 'group' ? info.value : null))
  /** The open group's members by id, for names over runs and the face beside the last bubble of one. */
  const memberById = computed(() => new Map((group.value?.members ?? []).map((m) => [m.id, m])))
  /**
   * Everybody a line of the open group can name: its members and those who left (D8: an old line keeps her name). Whoever is
   * in neither (blocked, hidden, banned) is not told by the database, and a deleted account has no id at all.
   */
  const authorById = computed(
    () => new Map<string, { id: string; name: string; avatarUrl: string | null }>([...(group.value?.formerMembers ?? []), ...(group.value?.members ?? [])].map((m) => [m.id, m])),
  )
  /** The open thread's key: the conversation, or the conversation and its chapter. */
  const key = computed(() => (conversationId.value ? threadKey(conversationId.value, chapterId.value) : null))
  const thread = computed(() => (key.value ? (threads[key.value] ?? null) : null))

  const buddy = useBuddyReadStore()
  /** The open chapter's thread is open to her (up to her marker, or opened anyway); the chat and a 1:1 always are. */
  const chapterOpen = computed(() => chapterId.value === null || buddy.chapterOpen(chapterId.value))
  /** Spoiler comments she tapped, by message key (this session). */
  const revealed = reactive(new Set<string>())
  /** The „Spoiler“ chip: the next comment or photo carries the mark. */
  const spoilerNext = ref(false)

  /**
   * No connection: the device says so, or her last send found none. The chat
   * says "Keine Verbindung. Wir versuchen es gleich noch einmal." and what she
   * writes waits in the queue until it is back.
   */
  const offline = computed(
    () => !live.online || (queueState.value?.status === 'waiting' && queueState.value.lastError === OFFLINE),
  )

  function api() {
    const client = useBackend()
    return client ? { chat: createChat(client), inbox: createInbox(client), groups: createGroups(client), list: createChatList(client) } : null
  }

  // ------------------------------------------------------------ the thread

  function markFresh(key: string) {
    fresh.add(key)
    setTimeout(() => fresh.delete(key), FRESH_MS)
  }

  /** Her message with `clientId` is stored already (its row is in the thread). */
  function delivered(job: ChatJob): boolean {
    return !!threads[threadKey(job.conversationId, job.chapterId ?? null)]?.messages.some((m) => m.clientId === job.clientId && m.senderId === me.value)
  }

  /**
   * Puts a stored message into its thread (if that is loaded): new, or the same
   * row again. One of hers that is still waiting in the queue (its answer was
   * lost, the channel brought the row) leaves the queue: it has arrived.
   */
  /** What the database leaves of a hidden message for everybody but its author (`message_as_read`). */
  const BLANK_MESSAGE = { kind: 'text', body: '', media: null, book: null, replyTo: null } as const

  function receive(message: Message): boolean {
    if (message.clientId && message.senderId === me.value && queue) {
      queue.remove(message.clientId)
      queue.dismissRefusal(message.clientId)
    }
    const t = threads[threadKey(message.conversationId, message.chapterId)]
    if (!t) return false
    const read = herReads[message.conversationId]
    if (read && !message.readAt && message.senderId === me.value && compareCreated(message, { createdAt: read.upTo }) <= 0) {
      message = { ...message, readAt: read.readAt }
    }
    // The thread's own rule (`@fabkho/chat`): merge by id or client id, else insert where the time says.
    return insertMessage(t.messages, message, (old, next) => ({ readAt: next.readAt ?? old.readAt }))
  }

  /** `at` is the thread's key. */
  function merge(at: string, messages: Message[]) {
    for (const message of messages) receive(message)
    if (at === key.value) scheduleRead()
  }

  /** The open conversation as the thread draws it: stored messages, then hers on the way. */
  const items = computed<ChatItem[]>(() => {
    const id = conversationId.value
    const at = key.value
    const chapter = chapterId.value
    const t = thread.value
    if (!id || !at || !t) return []
    const self = me.value
    const stored = t.messages.map<ChatItem>((m) => ({
      key: m.clientId ?? m.id,
      id: m.id,
      senderId: m.senderId,
      actorId: m.actorId,
      subjectId: m.subjectId,
      hidden: m.hidden,
      kind: m.kind,
      body: m.body,
      createdAt: m.createdAt,
      readAt: m.readAt,
      mine: m.senderId !== null && m.senderId === self,
      delivery: 'sent',
      error: null,
      ...reactionsOf(at, m.id, self),
      quote: quoteOf(at, m.replyTo),
      book: itemBook(m.book),
      spoiler: m.spoiler,
      buddyReadId: m.buddyReadId,
      veiled: m.senderId !== self && messageVeiled(m, revealed.has(m.clientId ?? m.id)),
      media: m.media
        ? {
            kind: m.media.kind,
            url: m.media.path
              ? (mediaUrls[m.media.path]?.url ?? (m.clientId ? (localPreviews[m.clientId] ?? null) : null))
              : m.media.url,
            path: m.media.path,
            width: m.media.width,
            height: m.media.height,
            removed: !m.media.path && !m.media.url,
            unavailable: m.media.path ? mediaUnavailable[m.media.path] === true : false,
            durationMs: m.media.durationMs,
            peaks: m.media.peaks,
            mime: m.media.kind === 'voice' ? mimeOfPath(m.media.path) : null,
          }
        : null,
    }))
    const sent = new Set(t.messages.filter((m) => m.senderId === self && m.clientId).map((m) => m.clientId))
    const snapshot = queueState.value
    const pending: ChatItem[] = []
    if (snapshot) {
      // Without a connection everything just waits (the banner says so); with
      // one, a send that failed and waits for its next try reads as failed.
      const waiting = offline.value
      for (const job of snapshot.jobs) {
        const p = job.payload
        if (p.conversationId !== id || (p.chapterId ?? null) !== chapter || sent.has(p.clientId)) continue
        const stuck = !waiting && job.attempts > 0 && job.id !== snapshot.inFlight
        pending.push(outgoing(p, stuck ? 'failed' : 'sending', null))
      }
      for (const refusal of snapshot.refusals) {
        const p = refusal.payload
        if (p.conversationId !== id || (p.chapterId ?? null) !== chapter || sent.has(p.clientId)) continue
        pending.push(outgoing(p, 'failed', refusal.error))
      }
    }
    for (const upload of Object.values(uploads)) {
      if (upload.conversationId !== id || upload.chapterId !== chapter) continue
      pending.push({
        key: upload.clientId,
        id: null,
        senderId: self,
        actorId: null,
        subjectId: null,
        hidden: false,
        kind: 'media',
        body: '',
        createdAt: upload.createdAt,
        readAt: null,
        mine: true,
        delivery: upload.status === 'failed' ? 'failed' : 'sending',
        error: upload.error,
        media: {
          kind: upload.kind,
          url: upload.preview,
          width: upload.width,
          height: upload.height,
          removed: false,
          durationMs: upload.voice?.durationMs ?? null,
          peaks: upload.voice?.peaks ?? null,
          mime: upload.voice?.mime ?? null,
        },
        reactions: [],
        myReaction: null,
        quote: quoteOf(at, upload.replyTo),
        book: null,
        spoiler: upload.spoiler,
        veiled: false,
      })
    }
    pending.sort(compareCreated)
    return [...stored, ...pending]
  })

  /** A card as the bubble draws it: the cover's path as its public URL. */
  function itemBook(book: MessageBook | null): ItemBook | null {
    if (!book) return null
    const client = book.cover ? useBackend() : null
    return { ...book, cover: book.cover && client ? coverPublicUrl(client, book.cover) : null }
  }

  /** A stored message's reactions as its bubble shows them: her pill first, one entry per emoji. */
  function reactionsOf(conversation: string, messageId: string, self: string | null) {
    const byMember = reactionsBy[conversation]?.[messageId]
    if (!byMember) return { reactions: [], myReaction: null }
    const myReaction = (self && byMember[self]) || null
    const list: ItemReaction[] = []
    for (const [member, emoji] of Object.entries(byMember)) {
      const mine = member === self
      const known = list.find((r) => r.emoji === emoji)
      if (known) {
        known.count++
        known.mine ||= mine
        known.hers ||= !mine
      } else {
        list.push({ emoji, count: 1, mine, hers: !mine })
      }
    }
    list.sort((a, b) => Number(b.mine) - Number(a.mine))
    return { reactions: list, myReaction }
  }

  /** The words a quote says besides her own: the base's `quotePreview` and `quoteName` take them in. */
  const replyWords: ReplyWords = {
    reply: { ...chatCopy.reply, gone: chatCopy.departed.phoneGone },
    media: chatCopy.media,
    voice: chatCopy.voice,
  }

  /** What a quote is drawn from: the message's own words, or the kind of message it is. */
  function quotedOf(
    message: Pick<Message, 'kind' | 'body'> & { media: Pick<NonNullable<Message['media']>, 'kind' | 'path' | 'url'> | null; book?: MessageBook | ItemBook | null },
  ): Quoted {
    const media = message.media
    return {
      // A card reads like the chat list's preview: „Lesestand: Middlemarch, S. 120“ (her words stay in the bubble).
      body: message.kind === 'book' ? bookPreview(message.book ?? null) : message.body,
      // A number she shared and that was cleared with her account.
      gone: message.kind === 'phone_share' && message.body === '',
      media: media ? { kind: media.kind, removed: !media.path && !media.url } : null,
    }
  }

  /**
   * Who a quoted message's sender is called: a 1:1's other member (her name is the conversation's), a group's member by
   * her id (a member who has gone, or whom the group no longer lists: „Ehemaliges Mitglied“; a deleted account:
   * „Gelöschtes Mitglied“).
   */
  function nameBehind(conversation: string | null, senderId: string | null): string {
    const about = conversation ? infos[conversation] : null
    if (about?.kind !== 'group') return about?.name ?? ''
    if (senderId === null) return DELETED_MEMBER_NAME
    const known = about.members.find((m) => m.id === senderId) ?? about.formerMembers.find((m) => m.id === senderId)
    return known?.name ?? groupsCopy.thread.unknownSender
  }

  /**
   * The quote a message carries: the message it answers, from the thread or from
   * what was fetched for it. Null while that fetch is out (it comes with the
   * quote a moment later), and null when it answers nothing; a message that is
   * gone reads "Nachricht gelöscht".
   */
  function quoteOf(at: string, replyTo: string | null | undefined): ItemQuote | null {
    if (!replyTo) return null
    const known = threads[at]?.messages.find((m) => m.id === replyTo) ?? quoted[replyTo]
    if (known) {
      const mine = known.senderId !== null && known.senderId === me.value
      // The Orga hid it: the database sent it blank, so the quote says why (its author still reads hers).
      const blank = known.hidden && !mine
      return {
        id: known.id,
        mine,
        name: quoteName(mine, mine ? '' : nameBehind(known.conversationId, known.senderId), replyWords),
        preview: blank ? safetyCopy.message.hidden : quotePreview(quotedOf(known), replyWords),
      }
    }
    if (replyTo in quoted) return { id: null, mine: false, name: '', preview: chatCopy.reply.deleted }
    return null
  }

  /** The quote bar over the composer: the message she is answering, as a quote draws it. */
  const replyQuote = computed<ItemQuote | null>(() => {
    const item = replyingTo.value
    if (!item) return null
    return {
      id: item.id,
      mine: item.mine,
      name: quoteName(item.mine, nameBehind(conversationId.value, item.senderId), replyWords),
      preview: quotePreview(quotedOf(item), replyWords),
    }
  })

  /** Fetches the originals of the open conversation's answers that it does not have loaded. */
  async function resolveQuotes() {
    const conversation = conversationId.value
    const t = key.value ? threads[key.value] : null
    const repo = api()
    if (!conversation || !t || !repo) return
    const loaded = new Set(t.messages.map((m) => m.id))
    const wanted = new Set<string>()
    const consider = (replyTo: string | null | undefined) => {
      if (replyTo && !loaded.has(replyTo) && !(replyTo in quoted) && !quoting.has(replyTo)) wanted.add(replyTo)
    }
    for (const m of t.messages) consider(m.replyTo)
    for (const job of queueState.value?.jobs ?? []) {
      if (job.payload.conversationId === conversation && (job.payload.chapterId ?? null) === chapterId.value) consider(job.payload.replyTo)
    }
    for (const upload of Object.values(uploads)) {
      if (upload.conversationId === conversation && upload.chapterId === chapterId.value) consider(upload.replyTo)
    }
    for (const id of wanted) {
      quoting.add(id)
      try {
        const result = await repo.chat.message(id)
        if (result.error === null) quoted[id] = result.data
      } finally {
        // Whatever happened (a refusal, a broken answer): this id is not being asked for any more.
        quoting.delete(id)
      }
    }
  }

  function outgoing(job: ChatJob, delivery: ChatItem['delivery'], reason: string | null): ChatItem {
    return {
      key: job.clientId,
      id: null,
      senderId: me.value,
      actorId: null,
      subjectId: null,
      hidden: false,
      kind: job.kind,
      body: job.body,
      createdAt: job.createdAt,
      readAt: null,
      mine: true,
      delivery,
      error: reason === SOMETHING_WRONG ? null : reason,
      reactions: [],
      myReaction: null,
      quote: quoteOf(threadKey(job.conversationId, job.chapterId ?? null), job.replyTo),
      spoiler: job.spoiler === true,
      veiled: false,
      book: job.kind === 'book' && job.book ? itemBook(messageBookOf(job.book)) : null,
      media: job.media
        ? {
            kind: job.media.kind,
            url: 'url' in job.media ? job.media.url : (mediaUrls[job.media.path]?.url ?? localPreviews[job.clientId] ?? null),
            path: 'url' in job.media ? null : job.media.path,
            width: 'width' in job.media ? job.media.width : 1,
            height: 'height' in job.media ? job.media.height : 1,
            removed: false,
            unavailable: 'url' in job.media ? false : mediaUnavailable[job.media.path] === true,
            durationMs: job.media.kind === 'voice' ? job.media.durationMs : null,
            peaks: job.media.kind === 'voice' ? job.media.peaks : null,
            mime: job.media.kind === 'voice' ? mimeOfPath(job.media.path) : null,
          }
        : null,
    }
  }

  // ---------------------------------------------------------------- pictures

  /** Signed URLs live 15 minutes; asked again after 12. */
  const URL_FRESH_MS = 12 * 60_000
  let urlsAsked = new Set<string>()

  /** Fetches signed URLs for the open thread's pictures it does not have (fresh) yet. */
  async function resolveMedia() {
    const id = conversationId.value
    const t = key.value ? threads[key.value] : null
    const repo = api()
    if (!t || !repo) return
    const now = Date.now()
    const wanted = new Set<string>()
    for (const m of t.messages) {
      const path = m.media?.path
      // A picture in a chapter she has not opened, or marked „Spoiler“ and not tapped, is not signed: no thumbnail, no egress.
      if (!mayLoadMedia(m, chapterOpen.value, revealed.has(m.clientId ?? m.id) || m.senderId === me.value)) continue
      if (path && !urlsAsked.has(path) && (!mediaUrls[path] || now - mediaUrls[path]!.at > URL_FRESH_MS)) wanted.add(path)
    }
    for (const job of queueState.value?.jobs ?? []) {
      const media = job.payload.media
      const path = media && 'path' in media ? media.path : null
      if (path && job.payload.conversationId === id && (job.payload.chapterId ?? null) === chapterId.value && chapterOpen.value && !urlsAsked.has(path) && !mediaUrls[path]) wanted.add(path)
    }
    if (wanted.size === 0) return
    const paths = [...wanted]
    for (const path of paths) urlsAsked.add(path)
    const result = await repo.chat.mediaUrls(paths)
    for (const path of paths) urlsAsked.delete(path)
    if (result.error !== null) {
      // Signing failed: nothing is coming for the pictures that failed to load, and an empty box is no answer.
      for (const path of Object.keys(mediaResigning)) {
        mediaUnavailable[path] = true
        delete mediaResigning[path]
      }
      return
    }
    const at = Date.now()
    for (const [path, url] of Object.entries(result.data)) {
      mediaUrls[path] = { url, at }
      delete mediaUnavailable[path]
      delete mediaResigning[path]
    }
    // A picture that failed to load and came back without a URL is not there any more: the bubble says so.
    for (const path of Object.keys(mediaResigning)) {
      if (!mediaUrls[path]) {
        mediaUnavailable[path] = true
        delete mediaResigning[path]
      }
    }
  }

  /**
   * A picture the browser could not load from the URL it had, until the answer of the sign call that was asked
   * for it is here: what does not come back is a picture that is not there any more.
   */
  const mediaResigning = reactive<Record<string, true>>({})
  /**
   * Pictures whose URL could not be signed again — the object is gone, or signing failed. The bubble says
   * „Bild gerade nicht verfügbar“ for them instead of keeping a box that will never fill (`ItemMedia.unavailable`).
   */
  const mediaUnavailable = reactive<Record<string, true>>({})

  /**
   * A picture in the thread did not load: its signed URL ran out (an old page asks for one fifteen minutes
   * old; the audit of 2026-10-14 saw 14 chat-media 400s) and is asked for again. A URL that was signed a
   * moment ago and still refuses is not a signature that ran out — the file is gone — and one the sign call
   * does not bring back is gone too; both end in „nicht verfügbar“ rather than in an empty box (`resolveMedia`).
   */
  function mediaFailed(path: string) {
    if (!worthSigningAgain(mediaUrls[path]?.at, Date.now())) {
      delete mediaUrls[path]
      mediaUnavailable[path] = true
      return
    }
    delete mediaUrls[path]
    delete mediaUnavailable[path]
    mediaResigning[path] = true
    void resolveMedia()
  }

  watch(
    () => [key.value, chapterOpen.value, revealed.size, thread.value?.messages.length, queueState.value?.jobs.length] as const,
    () => {
      void resolveMedia()
      void resolveQuotes()
    },
  )

  /** Starts storing a picture; once stored, its message joins the queue like a text. */
  async function startUpload(upload: Upload) {
    upload.status = 'uploading'
    upload.error = null
    const result = await upload.store()
    const current = uploads[upload.clientId]
    if (!current) return
    if (result.error !== null) {
      current.status = 'failed'
      current.error = result.error === SOMETHING_WRONG ? null : result.error
      return
    }
    delete uploads[upload.clientId]
    if (upload.preview) localPreviews[upload.clientId] = upload.preview
    const job: ChatJob = {
      conversationId: upload.conversationId,
      kind: 'media',
      body: '',
      clientId: upload.clientId,
      createdAt: upload.createdAt,
      media: result.data,
      replyTo: upload.replyTo ?? null,
      ...(upload.chapterId ? { chapterId: upload.chapterId, spoiler: upload.spoiler } : {}),
    }
    if (queue) queue.enqueue(upload.clientId, job)
    else void ready.then(() => queue?.enqueue(upload.clientId, job))
  }

  function beginUpload(
    kind: MediaKind,
    size: { width: number; height: number },
    preview: string | null,
    store: Upload['store'],
    voice?: Upload['voice'],
    replyTo: string | null = null,
  ): boolean {
    const id = conversationId.value
    if (!id || group.value?.left) return false
    if (!owner.value && me.value) attach(me.value)
    if (!owner.value) return false
    const clientId = newClientId()
    markFresh(clientId)
    // The „Spoiler“ chip marks the next comment or photo, once.
    const spoiler = chapterId.value !== null && spoilerNext.value
    spoilerNext.value = false
    uploads[clientId] = {
      conversationId: id,
      chapterId: chapterId.value,
      spoiler,
      clientId,
      kind,
      createdAt: new Date().toISOString(),
      preview,
      width: size.width,
      height: size.height,
      status: 'uploading',
      error: null,
      store,
      voice,
      replyTo,
    }
    void startUpload(uploads[clientId]!)
    return true
  }

  /**
   * "Foto": the picked file is made ready on the phone (≤ 1600 px, JPEG, no
   * EXIF), shown at once, uploaded into the conversation's folder and posted.
   * Resolves to a sentence when the file cannot be sent at all.
   */
  async function sendPhoto(file: File): Promise<string | null> {
    const id = conversationId.value
    const repo = api()
    if (!id || !repo) return SOMETHING_WRONG
    let prepared
    try {
      // A group's photos are 1280 px (the egress of up to 30 members); a 1:1's stay 1600.
      prepared = await preparePhoto(file, group.value ? GROUP_PHOTO_MAX_EDGE : undefined)
    } catch (error) {
      const reason = error instanceof PhotoError ? error.reason : 'unreadable'
      return chatCopy.photoErrors[reason]
    }
    const preview = URL.createObjectURL(prepared.blob)
    const conversation = id
    const replyTo = replyingTo.value?.id ?? null
    const started = beginUpload(
      prepared.kind,
      prepared,
      preview,
      async () => {
        const stored = await repo.chat.uploadPhoto(conversation, prepared.blob)
        return stored.error !== null
          ? stored
          : { data: { kind: prepared.kind, path: stored.data, width: prepared.width, height: prepared.height }, error: null }
      },
      undefined,
      replyTo,
    )
    if (started) replyingTo.value = null
    stick()
    return null
  }

  /**
   * "Sprachnachricht": a finished recording (the composer's recorder, `useVoiceRecorder`) goes the
   * photo's way: shown at once (and playable from the device's own copy), uploaded into the
   * conversation's folder, then posted by `send_voice` through the queue. Resolves to a sentence when it
   * cannot be sent at all (too short, too large, a type the bucket does not take).
   */
  function sendVoice(voice: { blob: Blob; durationMs: number; peaks: number[] }): string | null {
    const id = conversationId.value
    const repo = api()
    if (!id || !repo || chapterId.value) return SOMETHING_WRONG // a recording never goes into a thread (D20)
    const rejection = checkVoice(voice.blob, voice.durationMs, VOICE_LIMITS)
    if (rejection) return chatCopy.voice.errors[rejection]
    const mime = voiceMime(voice.blob.type)!
    const durationMs = Math.min(Math.round(voice.durationMs), VOICE_MAX_MS)
    const preview = URL.createObjectURL(voice.blob)
    const conversation = id
    const replyTo = replyingTo.value?.id ?? null
    const started = beginUpload(
      'voice',
      { width: 1, height: 1 },
      preview,
      async () => {
        const stored = await repo.chat.uploadVoice(conversation, voice.blob)
        return stored.error !== null
          ? stored
          : { data: { kind: 'voice', path: stored.data, durationMs, peaks: voice.peaks }, error: null }
      },
      { durationMs, peaks: voice.peaks, mime },
      replyTo,
    )
    if (!started) {
      URL.revokeObjectURL(preview)
      return SOMETHING_WRONG
    }
    replyingTo.value = null
    stick()
    return null
  }

  // ------------------------------------------------------------ KLIPY

  /**
   * KLIPY's key is public (it is in the request path; NUXT_PUBLIC_KLIPY_KEY); without it the
   * composer offers no GIFs, as without a VAPID key there is no push.
   */
  const gifsConfigured = computed(() => String(useRuntimeConfig().public.klipyKey ?? '').trim() !== '')
  let klipy: ReturnType<typeof createKlipy> | null = null
  let klipyFor: string | null = null
  let customer: Promise<string | null> | null = null

  /** The calls to KLIPY, with an opaque id of the signed-in member (never her id). */
  function klipyApi() {
    const key = String(useRuntimeConfig().public.klipyKey ?? '').trim()
    if (!key) return null
    const who = me.value
    if (!klipy || klipyFor !== who) {
      customer = who ? customerIdFor(who) : null
      klipy = createKlipy({ key, customerId: () => customer ?? Promise.resolve(null) })
      klipyFor = who
    }
    return klipy
  }

  /** The GIF picker's search, or its `feed` while the words are empty; `page` from 1. */
  function gifs(q: string, page = 1, feed?: GifFeed) {
    return klipyApi()?.gifs(q, page, feed) ?? Promise.resolve({ data: null, error: SOMETHING_WRONG })
  }

  /**
   * A GIF from the picker: shown at once, posted as KLIPY's address (nothing is copied; `q`
   * is the search words that found it, for KLIPY's share count).
   */
  function sendGif(gif: GifItem, q = ''): boolean {
    const started = beginUpload(
      'gif',
      { width: gif.sentWidth, height: gif.sentHeight },
      gif.preview,
      () =>
        Promise.resolve({ data: { kind: 'gif', url: gif.url, width: gif.sentWidth, height: gif.sentHeight }, error: null }),
      undefined,
      replyingTo.value?.id ?? null,
    )
    if (started) {
      replyingTo.value = null
      stick()
      void klipyApi()?.share(gif, q)
    }
    return started
  }

  /** Tells KLIPY a GIF was sent (its share count; `q` the words that found it): the Feed's comments use the picker too. */
  function shareGif(gif: GifItem, q = '') {
    void klipyApi()?.share(gif, q)
  }

  /** The page keeps the thread at its newest when she sends; it listens for this. */
  const sentAt = ref(0)
  function stick() {
    sentAt.value = Date.now()
  }

  /** Her last stored message, once the other one has read it: where "Gelesen" goes. */
  const readKey = computed<string | null>(() => {
    // „Gelesen“ is 1:1 only: a group has no read receipts (D9).
    if (info.value?.kind === 'group') return null
    const list = items.value
    const last = [...list].reverse().find((item) => item.mine)
    return last && last.delivery === 'sent' && last.readAt ? last.key : null
  })

  // ------------------------------------------------------------- open / load

  let generation = 0

  /**
   * Who a conversation is with, or what the group is: a 1:1's `conversation_info`, a group's `group_info`. The kind is
   * known from the cache or Friends' row; a conversation opened by its address alone (a deep link, a push) is asked as a
   * 1:1 first and as a group when the database knows no such 1:1 (one more call, for groups only). A conversation that
   * is neither fails with the 1:1 sentence, as it always did.
   */
  async function readInfo(repo: NonNullable<ReturnType<typeof api>>, id: string, hint?: 'direct' | 'group'): Promise<Loaded<ConversationInfo>> {
    const inboxRow = useInboxStore().conversations.find((c) => c.conversationId === id)
    const kind = hint ?? infos[id]?.kind ?? inboxRow?.kind
    if (kind === 'group') return repo.groups.info(id)
    const direct = await repo.chat.info(id)
    if (direct.error === null || kind === 'direct' || direct.error !== UNAVAILABLE) return direct
    const asGroup = await repo.groups.info(id)
    return asGroup.error === GROUP_UNAVAILABLE ? direct : asGroup
  }

  /** A group's names are what the Friends list words a live line from (`stores/inbox.ts`). */
  function noteGroup(about: ConversationInfo) {
    if (about.kind === 'group') useInboxStore().learnNames([...about.formerMembers, ...about.members])
  }

  /** The conversation is not there for her: no such one, or a group she is not in. */
  const isUnavailable = (error: string | null) => error === UNAVAILABLE || error === GROUP_UNAVAILABLE

  /**
   * Opening a 1:1 brings it back into the list when she had hidden it, or when the list has not been read yet (cold
   * start): `unhide_conversation` is idempotent and the server's `conversation.state` follows. Groups are never hidden
   * this way; a failure does not keep the chat from opening.
   */
  function unhideOnOpen(list: ChatList, id: string, kind: ConversationInfo['kind']) {
    if (kind !== 'direct') return
    const row = useInboxStore().conversations.find((c) => c.conversationId === id)
    if (row?.kind === 'direct' && !row.hidden) return
    void list.unhideConversation(id).catch(() => {})
  }

  /**
   * Shows `id`: from the cache at once if it was open before, then from the server. With `chapter` it is that chapter's
   * comment thread of a buddy read in the group `id` (G11), under its own key.
   */
  async function open(id: string, chapter: string | null = null): Promise<void> {
    const mine = ++generation
    const at = threadKey(id, chapter)
    if (key.value !== at) {
      olderStatus.value = 'idle'
      replyingTo.value = null
      spoilerNext.value = false
    }
    conversationId.value = id
    chapterId.value = chapter
    error.value = null
    status.value = threads[at] && infos[id] ? 'ready' : 'loading'
    const repo = api()
    if (!repo) {
      status.value = 'error'
      error.value = SOMETHING_WRONG
      return
    }
    // A thread held from an earlier visit shows at once and only catches up.
    // Otherwise an empty one takes what arrives live while the first page loads.
    const held = threads[at]?.messages.length ? threads[at]! : null
    if (!threads[at]) threads[at] = { messages: [], hasMore: false }
    const newest = held?.messages.at(-1)
    const [head, page, since, reactions] = await Promise.all([
      readInfo(repo, id),
      // The newest page: the thread the first time; on a return, the read states as they are now.
      repo.chat.messages(id, { chapterId: chapter }),
      newest ? repo.chat.messagesSince(id, newest.createdAt, chapter) : Promise.resolve(null),
      repo.chat.reactions(id, chapter),
    ])
    if (mine !== generation) return
    const failed = head.error ?? (held ? null : page.error)
    if (failed !== null) {
      if (!held) delete threads[at]
      status.value = isUnavailable(failed) ? 'unavailable' : held ? 'ready' : 'error'
      error.value = failed
      return
    }
    infos[id] = head.data!
    noteGroup(head.data!)
    unhideOnOpen(repo.list, id, head.data!.kind)
    const t = threads[at]!
    if (since && since.error === null) merge(at, since.data)
    if (page.error === null) {
      merge(at, [...page.data.messages].reverse())
      if (!held) t.hasMore = page.data.hasMore
    }
    if (reactions.error === null) setReactions(at, reactions.data)
    status.value = 'ready'
    scheduleRead()
  }

  /**
   * Reads a conversation into the cache before she opens it (Friends' preload, for the
   * newest one): its head, the newest page, the reactions and the companion's head data,
   * so `open` finds it all there and the chat stands at once. Nothing is shown, marked
   * read or put on the open conversation; a thread that is open already, or cached, is
   * left alone, and what could not be read is simply not cached.
   */
  async function warm(id: string, memberId: string | null, isHost: boolean, kind: 'direct' | 'group' = 'direct'): Promise<void> {
    if (threads[id] || conversationId.value === id) return
    const repo = api()
    const mine = attachment
    if (!repo) return
    const [head, page, reactions] = await Promise.all([
      readInfo(repo, id, kind),
      repo.chat.messages(id),
      repo.chat.reactions(id),
      memberId && kind === 'direct' ? loadCompanion(memberId, isHost) : null,
    ])
    // Signed out meanwhile, or opened by her (then `open` owns the thread).
    if (mine !== attachment || threads[id] || head.error !== null || page.error !== null) return
    infos[id] = head.data
    noteGroup(head.data)
    threads[id] = { messages: [], hasMore: page.data.hasMore }
    merge(id, [...page.data.messages].reverse())
    if (reactions.error === null) setReactions(id, reactions.data)
  }

  /** Who the conversation is with, again; kept only when it could be read. */
  async function refreshInfo(id: string) {
    const repo = api()
    if (!repo) return
    const head = await readInfo(repo, id)
    if (head.error === null) {
      infos[id] = head.data
      noteGroup(head.data)
      return
    }
    // A group she was just taken out of, or left on another device: what is on screen stays to read, nothing more goes in.
    const was = infos[id]
    if (was?.kind === 'group' && head.error === GROUP_UNAVAILABLE) infos[id] = { ...was, left: true }
  }

  /** She left the chat. The thread stays cached. */
  function close() {
    generation++
    replyingTo.value = null
    conversationId.value = null
    chapterId.value = null
    status.value = 'idle'
    visible.value = false
    clearTimeout(readTimer)
  }

  /**
   * The head's data for `memberId` (`companions`), asked again on an open once the last read is older
   * than `COMPANION_FRESH_MS` (r10: „Was euch verbindet“ compares her with every member). A part that
   * cannot be read is left out (no town, no „Was euch verbindet“), never an error: the head is a
   * greeting, the thread does not wait on it beyond its answer. Her links are never shown here, so
   * they are not asked for.
   */
  function loadCompanion(memberId: string, isHost: boolean): Promise<void> {
    return companionGate.run(memberId, async () => {
      const client = useBackend()
      if (!client) {
        companions[memberId] ??= { profile: null, shared: [] }
        return false
      }
      const [profile, reasons] = await Promise.all([
        createMembers(client).getMemberProfile(memberId, { handles: false }),
        isHost ? null : createMatching(client).sharedWith(memberId),
      ])
      const known = companions[memberId]
      companions[memberId] = {
        profile: profile.error === null ? profile.data : (known?.profile ?? null),
        shared: reasons && reasons.error === null && reasons.data ? reasons.data : (known?.shared ?? []),
      }
      return profile.error === null && (!reasons || reasons.error === null)
    })
  }

  /** The page above the oldest she has; resolves true when something was added. */
  async function loadOlder(): Promise<boolean> {
    const id = conversationId.value
    const t = key.value ? threads[key.value] : null
    if (!id || !t || !t.hasMore || olderStatus.value === 'loading') return false
    const oldest = t.messages[0]
    if (!oldest) return false
    const repo = api()
    if (!repo) return false
    olderStatus.value = 'loading'
    const at = key.value
    const result = await repo.chat.messages(id, { before: oldest.createdAt, chapterId: chapterId.value })
    if (key.value !== at) return false
    if (result.error !== null) {
      olderStatus.value = 'error'
      return false
    }
    const known = new Set(t.messages.map((m) => m.id))
    const older = [...result.data.messages].reverse().filter((m) => !known.has(m.id))
    t.messages.unshift(...older)
    t.hasMore = result.data.hasMore
    olderStatus.value = 'idle'
    return older.length > 0
  }

  /**
   * What may have been missed while the channel was down: the messages after
   * the newest she has, and the newest page again for its read states (a
   * `message.read` that never came).
   */
  async function catchUp() {
    const id = conversationId.value
    const at = key.value
    const chapter = chapterId.value
    const newest = at ? threads[at]?.messages.at(-1) : null
    const repo = api()
    if (!id || !at || !newest || !repo) return
    const [since, page, reactions] = await Promise.all([
      repo.chat.messagesSince(id, newest.createdAt, chapter),
      repo.chat.messages(id, { chapterId: chapter }),
      repo.chat.reactions(id, chapter),
    ])
    if (since.error === null) merge(at, since.data)
    if (page.error === null) merge(at, [...page.data.messages].reverse())
    if (reactions.error === null) setReactions(at, reactions.data)
  }

  // -------------------------------------------------------------- reactions

  /** Her own reactions on their way: message id → what she chose (null: taken back). Kept over a reload of the table. */
  const reacting = new Map<string, ReactionEmoji | null>()

  /** The conversation's reactions as the table has them (hers on their way stay as she chose). */
  function setReactions(conversation: string, list: Reaction[]) {
    const next: Record<string, Record<string, ReactionEmoji>> = {}
    for (const r of list) (next[r.messageId] ??= {})[r.accountId] = r.emoji
    const self = me.value
    if (self) {
      for (const [messageId, emoji] of reacting) {
        const byMember = (next[messageId] ??= {})
        if (emoji) byMember[self] = emoji
        else delete byMember[self]
      }
    }
    reactionsBy[conversation] = next
  }

  function putReaction(conversation: string, messageId: string, member: string, emoji: ReactionEmoji | null) {
    const byMessage = (reactionsBy[conversation] ??= {})
    const byMember = (byMessage[messageId] ??= {})
    if (emoji) byMember[member] = emoji
    else delete byMember[member]
    if (Object.keys(byMember).length === 0) delete byMessage[messageId]
  }

  /**
   * Her reaction on a stored message of the open conversation: `emoji`, or none
   * when she picks the one she has (the same again takes it back). Shown at once;
   * put back as it was when the database refuses or the network fails. Resolves
   * false then.
   */
  async function react(messageId: string, emoji: ReactionEmoji): Promise<boolean> {
    const id = key.value
    const self = me.value
    const repo = api()
    if (!id || !self || !repo) return false
    const before = reactionsBy[id]?.[messageId]?.[self] ?? null
    const next = before === emoji ? null : emoji
    reacting.set(messageId, next)
    putReaction(id, messageId, self, next)
    const result = await repo.chat.react(messageId, self, next)
    // A later choice on the same message decides; this one is done.
    if (reacting.get(messageId) !== next) return result.error === null
    reacting.delete(messageId)
    if (result.error !== null) {
      putReaction(id, messageId, self, before)
      return false
    }
    return true
  }

  // ------------------------------------------------------------------- read

  let readTimer: ReturnType<typeof setTimeout> | undefined

  function setVisible(next: boolean) {
    visible.value = next
    if (next) scheduleRead()
  }

  /** Marks the other one's unread messages read, a moment after they are on screen. */
  function scheduleRead() {
    clearTimeout(readTimer)
    readTimer = setTimeout(() => void markRead(), 300)
  }

  async function markRead() {
    const id = conversationId.value
    const at = key.value
    const chapter = chapterId.value
    const t = at ? threads[at] : null
    const self = me.value
    if (!id || !at || !t || !self || !visible.value || status.value !== 'ready') return
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    // A chapter she has not opened is not read (nothing of it is on screen: the confirm is).
    if (!chapterOpen.value) return
    const about = infos[id]
    if (about?.kind === 'group') {
      // A group has her cursor on the server, no mark per message (D9): tell it how far she has read, once per new line.
      // A chapter thread has its own cursor (`buddy_read_cursors`), under the thread's key here.
      if (about.left) return
      const point = readPoint(t.messages, groupMarked[at] ?? null, self)
      const repo = api()
      if (!point || !repo) return
      const before = groupMarked[at] ?? null
      groupMarked[at] = point
      const result = await repo.chat.markRead(id, point, chapter)
      // Not told: ask again with the next line (or the next visit), not never.
      if (result.error !== null && groupMarked[at] === point) groupMarked[at] = before
      else if (result.error === null && chapter) buddy.noteRead(chapter)
      return
    }
    // Hers, a departed member's (`senderId` null) included; never a system line.
    const unread = t.messages.filter((m) => m.kind !== 'system' && m.senderId !== self && !m.readAt)
    if (unread.length === 0) return
    const repo = api()
    if (!repo) return
    const upTo = unread.at(-1)!.createdAt
    const result = await repo.chat.markRead(id, upTo)
    if (result.error !== null) return
    const now = new Date().toISOString()
    for (const m of t.messages) {
      if (m.kind !== 'system' && m.senderId !== self && !m.readAt && compareCreated(m, { createdAt: upTo }) <= 0) m.readAt = now
    }
  }

  // ------------------------------------------------------------------- live

  /**
   * `message.hidden` (no words in it): a hide blanks the loaded message the way the database serves it to everybody but its
   * author (hers keeps her words, with the line); a show reads that one message again, `conversation_message` answers with
   * what she may read. Nothing loaded, nothing to do.
   */
  /** A loaded message of the conversation (its chat or any chapter's thread). */
  function findLoaded(conversation: string, messageId: string): Message | undefined {
    for (const [at, t] of Object.entries(threads)) {
      if (at !== conversation && !at.startsWith(`${conversation}#`)) continue
      const found = t.messages.find((m) => m.id === messageId)
      if (found) return found
    }
    return undefined
  }

  async function applyHidden(event: { conversationId: string; messageId: string; hidden: boolean }) {
    const known = findLoaded(event.conversationId, event.messageId) ?? quoted[event.messageId]
    if (!known) return
    if (event.hidden) {
      known.hidden = true
      if (known.senderId !== me.value) Object.assign(known, BLANK_MESSAGE)
      return
    }
    const repo = api()
    const fresh = repo ? await repo.chat.message(event.messageId) : null
    if (fresh?.data) Object.assign(known, { ...fresh.data, readAt: known.readAt ?? fresh.data.readAt })
  }

  let listening = false
  function listen() {
    if (listening) return
    listening = true
    const onNew = ({ message }: { message: Message }) => {
      const added = receive(message)
      const open = threadKey(message.conversationId, message.chapterId) === key.value
      if (!added || !open) return
      // Hers with the Arrive motion; one of her own from another device scales in like one sent here.
      markFresh(message.clientId ?? message.id)
      if (message.senderId !== me.value) scheduleRead()
    }
    live.on('message.new', onNew)
    // A comment in a chapter (G11) comes under its own event, so a client without chapters never sees one.
    live.on('chapter.message.new', onNew)
    live.on('chapter.message.read', ({ conversationId: id, chapterId: chapter, upTo }) => {
      // Her own cursor from another device: moved, nothing marked on a bubble.
      const at = threadKey(id, chapter)
      groupMarked[at] = laterCursor(groupMarked[at] ?? null, upTo)
    })
    live.on('chapter.message.reaction', ({ conversationId: id, chapterId: chapter, messageId, accountId, emoji }) => {
      if (accountId === me.value && reacting.has(messageId)) return
      putReaction(threadKey(id, chapter), messageId, accountId, emoji)
    })
    live.on('message.read', ({ conversationId: id, readerId, upTo, readAt }) => {
      // A group's `message.read` is hers only (another device of hers): the cursor moves, nothing is marked read on a bubble.
      if (infos[id]?.kind === 'group') {
        groupMarked[id] = laterCursor(groupMarked[id] ?? null, upTo)
        return
      }
      const fromHer = readerId !== me.value
      const before = herReads[id]
      if (fromHer && (!before || compareCreated({ createdAt: upTo }, { createdAt: before.upTo }) > 0)) {
        herReads[id] = { upTo, readAt }
      }
      const t = threads[id]
      if (!t) return
      for (const m of t.messages) {
        if (m.readAt || m.kind === 'system') continue
        const mine = m.senderId === me.value
        // Her reading marks my bubbles; my reading (on another device) marks hers.
        if (mine !== fromHer) continue
        if (compareCreated(m, { createdAt: upTo }) <= 0) m.readAt = readAt
      }
    })
    live.on('message.reaction', ({ conversationId: id, messageId, accountId, emoji }) => {
      // Hers on its way decides until its answer is back.
      if (accountId === me.value && reacting.has(messageId)) return
      putReaction(id, messageId, accountId, emoji)
    })
    // A group's members, name or roles changed, or she was taken out of it: the open one reads its head again.
    live.on('group.changed', ({ conversationId: id }) => {
      if (id === conversationId.value) void refreshInfo(id)
    })
    // The Orga hid or showed one message of a group (D7): the loaded copy follows without a reload.
    live.on('message.hidden', (event) => void applyHidden(event))
    live.on('resync', () => void catchUp())
    // The member of the open chat deleted her account (#21): the head turns
    // into "Gelöschtes Mitglied" and the composer into the read-only line.
    live.on('inbox.changed', ({ memberId, state }) => {
      const id = conversationId.value
      const about = id ? infos[id] : null
      if (state !== 'none' || !id || about?.kind !== 'direct' || about.memberId !== memberId) return
      void refreshInfo(id)
    })
  }

  // ----------------------------------------------------------------- sending

  async function runJob(job: ChatJob): Promise<JobOutcome> {
    // The live channel may have brought the row while this waited for its next try.
    if (delivered(job)) return { ok: true }
    const repo = api()
    if (!repo) return { ok: false, retry: true, error: SOMETHING_WRONG, giveUpAfter: UNEXPLAINED_ATTEMPTS }
    const where = { chapterId: job.chapterId ?? null, spoiler: job.spoiler === true }
    const result =
      job.kind === 'phone_share'
        ? await repo.chat.sharePhone(job.conversationId, job.clientId)
        : job.kind === 'book' && job.book
          ? await repo.chat.sendBook(job.conversationId, job.book, job.body, job.clientId, job.replyTo ?? null, where)
          : job.kind === 'media' && job.media
            ? await repo.chat.sendMedia(job.conversationId, job.media, job.clientId, job.replyTo ?? null, where)
            : await repo.chat.send(job.conversationId, job.body, job.clientId, job.replyTo ?? null, where)
    if (result.error === null) {
      receive(result.data)
      // Her message went out: the moment to offer push notifications (#18).
      usePushStore().noteMoment()
      return { ok: true }
    }
    if (delivered(job)) return { ok: true }
    if (!isRetryable({ error: result.error, field: null })) {
      return { ok: false, retry: false, error: result.error, field: null }
    }
    // No connection is waited out however long it takes; what the server did
    // not explain is tried a few times, then handed back to her.
    return result.error === SOMETHING_WRONG
      ? { ok: false, retry: true, error: result.error, giveUpAfter: UNEXPLAINED_ATTEMPTS }
      : { ok: false, retry: true, error: result.error }
  }

  let kicking = false
  /**
   * Picks up `memberId`'s queue (what waits from a reload or a killed app goes
   * out from here, whatever screen she is on). The realtime plugin calls it.
   * The tab first claims a queue key of its own, then takes over the lines of
   * tabs that are gone (`queueOwnership.ts`); a message sent in between waits
   * for that (`ready`), a few milliseconds.
   */
  function attach(memberId: string) {
    listen()
    if (owner.value === memberId) return
    // Somebody else's state goes; a first attach keeps what this member has open.
    if (owner.value !== null && owner.value !== memberId) detach()
    queue?.stop()
    owner.value = memberId
    const mine = ++attachment
    ready = openQueue(memberId, mine)
  }

  async function openQueue(memberId: string, mine: number) {
    const storage = import.meta.client ? window.localStorage : null
    let key = queueKey(memberId)
    let claimed: TabQueue | null = null
    if (storage && typeof navigator !== 'undefined' && navigator.locks) {
      try {
        claimed = await claimQueue({
          storage,
          locks: navigator.locks,
          tabStorage: window.sessionStorage,
          prefix: queueKey(memberId),
        })
        key = claimed.key
      } catch {
        claimed = null // the shared key, as before
      }
    }
    if (mine !== attachment) {
      claimed?.release() // signed out, or somebody else, while the claim was under way
      return
    }
    tabQueue = claimed
    queue = createSaveQueue<ChatJob>({
      storage,
      storageKey: key,
      run: runJob,
      onChange: (snapshot) => (queueState.value = snapshot),
    })
    queueState.value = queue.snapshot()
    queue.start()
    void adoptOrphans()
    if (!kicking && import.meta.client) {
      kicking = true
      // Back online, or the app is being left (iOS may kill it any moment after).
      // Coming back is also when a tab that was closed offline has left its line behind.
      window.addEventListener('online', () => {
        queue?.kick()
        void adoptOrphans()
      })
      window.addEventListener('pagehide', () => queue?.kick())
      document.addEventListener('visibilitychange', () => {
        queue?.kick()
        if (document.visibilityState === 'visible') void adoptOrphans()
      })
      window.setInterval(() => void adoptOrphans(), ORPHAN_SWEEP_MS)
    }
  }

  /** The lines of this member's closed tabs become this tab's (a no-op without Web Locks). */
  async function adoptOrphans() {
    const own = queue
    if (!tabQueue || !own) return
    try {
      await tabQueue.adoptOrphans((raw) => {
        const stored = parseStoredQueue<ChatJob>(raw)
        own.adopt(stored.jobs, stored.refusals)
      })
    } catch {
      // Storage unavailable: the next sweep tries again.
    }
  }

  /** Signed out, or somebody else: her queue stays on the device and stops being sent; the cache goes. */
  function detach() {
    attachment++
    queue?.stop()
    queue = null
    tabQueue?.release()
    tabQueue = null
    owner.value = null
    queueState.value = null
    ownPhone.value = undefined
    generation++
    buddy.reset()
    conversationId.value = null
    chapterId.value = null
    spoilerNext.value = false
    revealed.clear()
    status.value = 'idle'
    for (const key of Object.keys(threads)) delete threads[key]
    for (const key of Object.keys(infos)) delete infos[key]
    for (const key of Object.keys(drafts)) delete drafts[key]
    for (const key of Object.keys(herReads)) delete herReads[key]
    for (const key of Object.keys(groupMarked)) delete groupMarked[key]
    for (const key of Object.keys(reactionsBy)) delete reactionsBy[key]
    for (const key of Object.keys(companions)) delete companions[key]
    companionGate.forget()
    reacting.clear()
    for (const key of Object.keys(uploads)) delete uploads[key]
    for (const key of Object.keys(mediaUrls)) delete mediaUrls[key]
    for (const key of Object.keys(mediaResigning)) delete mediaResigning[key]
    for (const key of Object.keys(mediaUnavailable)) delete mediaUnavailable[key]
    for (const key of Object.keys(quoted)) delete quoted[key]
    quoting = new Set()
    replyingTo.value = null
    for (const [key, url] of Object.entries(localPreviews)) {
      URL.revokeObjectURL(url)
      delete localPreviews[key]
    }
    urlsAsked = new Set()
  }

  function enqueue(kind: OutgoingKind, body: string, replyTo: string | null = null, book?: MessageBookPayload): boolean {
    const id = conversationId.value
    const chapter = chapterId.value
    if (!id || (group.value && group.value.left)) return false
    if (!owner.value && me.value) attach(me.value)
    if (!owner.value) return false
    const clientId = newClientId()
    markFresh(clientId)
    // A comment in a chapter carries the chapter and, once, the „Spoiler“ mark the chip set.
    const spoiler = chapter !== null && spoilerNext.value
    if (chapter !== null) spoilerNext.value = false
    const job: ChatJob = {
      conversationId: id,
      kind,
      body,
      clientId,
      createdAt: new Date().toISOString(),
      replyTo,
      ...(book ? { book } : {}),
      ...(chapter ? { chapterId: chapter, spoiler } : {}),
    }
    if (queue) queue.enqueue(clientId, job)
    else void ready.then(() => queue?.enqueue(clientId, job)) // the tab is still claiming its queue
    return true
  }

  /**
   * She answers a stored message of the open conversation: the quote stands above
   * the field until she sends (then it rides along) or takes it back. A message
   * that is not there yet, or a system line, cannot be answered.
   */
  function startReply(item: ChatItem): boolean {
    if (!item.id || item.kind === 'system' || item.delivery !== 'sent') return false
    replyingTo.value = item
    return true
  }

  /** She takes the quote back: the next message answers nothing. */
  function cancelReply() {
    replyingTo.value = null
  }

  /** Sends a text now (optimistically). Blank text is not sent. */
  function send(text: string): boolean {
    const body = text.trim()
    if (!body) return false
    const sent = enqueue('text', body, replyingTo.value?.id ?? null)
    if (sent) replyingTo.value = null
    return sent
  }

  /**
   * „Lesestand teilen“, confirmed (D10): our server keeps the picked book's cover first (6 s at most, else the card
   * has none; the same as for a Feed book post), then the card is queued and shows at once, like any message. Her words
   * ride along as the body. False for a draft that is no card, or when she has left the conversation meanwhile.
   */
  async function sendBook(draft: BookDraft, words: string, keptCover?: string | null): Promise<boolean> {
    const id = conversationId.value
    if (!id || messageBookProblem(draft) !== null) return false
    const repo = api()
    const source = draft.book?.source ?? null
    // A „Stelle“ in a chapter thread has the buddy read's book, whose cover our server holds already.
    const cover = keptCover !== undefined ? keptCover : source && repo ? await repo.chat.keepCover(source) : null
    if (conversationId.value !== id) return false
    const sent = enqueue('book', words.trim().slice(0, MESSAGE_MAX), replyingTo.value?.id ?? null, messageBookPayload(draft, cover))
    if (sent) {
      replyingTo.value = null
      stick()
    }
    return sent
  }

  /** A bubble that did not go out: once more, with the same client id. */
  function retry(key: string) {
    const upload = uploads[key]
    if (upload) {
      if (upload.status === 'failed') void startUpload(upload)
      return
    }
    if (!queue) return
    const snapshot = queue.snapshot()
    const refusal = snapshot.refusals.find((r) => r.key === key)
    if (refusal) queue.enqueue(key, refusal.payload)
    else queue.kick()
  }

  // ------------------------------------------------------------------ phone

  /** Her stored number, for the share sheet (asked once per session). */
  async function loadOwnPhone(): Promise<Loaded<string | null>> {
    if (ownPhone.value !== undefined) return { data: ownPhone.value, error: null }
    const repo = api()
    if (!repo) return { data: null, error: SOMETHING_WRONG }
    const result = await repo.chat.getOwnPhone()
    if (result.error === null) ownPhone.value = result.data
    return result
  }

  /** Stores what she typed (the database normalises it); resolves to the stored E.164 or the sentence. */
  async function savePhone(input: string): Promise<Loaded<string | null>> {
    const repo = api()
    if (!repo) return { data: null, error: SOMETHING_WRONG }
    const result = await repo.chat.setPhone(input)
    if (result.error === null) ownPhone.value = result.data
    return result
  }

  /** "Nummer teilen", confirmed: the card shows at once with her number, the share is queued. */
  function sharePhone(): boolean {
    if (!ownPhone.value) return false
    return enqueue('phone_share', ownPhone.value)
  }

  // ---------------------------------------------------------- from the sheet

  /** "Nachricht" in the profile sheet: the conversation with `memberId` (null when not connected). */
  async function conversationWith(memberId: string): Promise<Loaded<string | null>> {
    const repo = api()
    if (!repo) return { data: null, error: SOMETHING_WRONG }
    return repo.inbox.conversationWith(memberId)
  }

  // -------------------------------------------------------------------- group

  /** A group's head as the store has it (the open one, a warmed one, or one a Friends row's face read); null when not read yet. */
  function groupOf(id: string): GroupInfo | null {
    const known = infos[id]
    return known?.kind === 'group' ? known : null
  }

  /**
   * Reads a group's info (`group_info`) for the info sheet; what is cached stays until the answer is there. Resolves to the
   * sentence when it could not be read.
   */
  async function loadGroup(id: string): Promise<string | null> {
    const repo = api()
    if (!repo) return SOMETHING_WRONG
    const result = await repo.groups.info(id)
    if (result.error !== null) return result.error
    infos[id] = result.data
    noteGroup(result.data)
    return null
  }

  /**
   * „Gruppe verlassen“, confirmed: the group leaves her list and she reads nothing of it any more; the others see a
   * quiet line. Its cached thread goes, Friends reads the list again. Resolves to the sentence when it did not work.
   */
  async function leaveGroup(id: string): Promise<string | null> {
    const repo = api()
    if (!repo) return SOMETHING_WRONG
    const result = await repo.groups.leave(id)
    if (result.error !== null) return result.error
    for (const at of Object.keys(threads)) if (at === id || at.startsWith(`${id}#`)) delete threads[at]
    for (const at of Object.keys(reactionsBy)) if (at === id || at.startsWith(`${id}#`)) delete reactionsBy[at]
    for (const at of Object.keys(groupMarked)) if (at === id || at.startsWith(`${id}#`)) delete groupMarked[at]
    delete infos[id]
    buddy.forgetGroup(id)
    void useInboxStore().load()
    return null
  }

  /**
   * The management calls of the info sheet (admins; the database decides who may). Each reads the group's head again on
   * success, so the sheet shows what the database has; a change also reaches the others through `group.changed` and the
   * system line it writes. They resolve to the sentence when it did not work, else null.
   */
  async function manage(id: string, call: (groups: NonNullable<ReturnType<typeof api>>['groups']) => Promise<{ error: string | null }>): Promise<string | null> {
    const repo = api()
    if (!repo || infos[id]?.kind !== 'group') return SOMETHING_WRONG
    const result = await call(repo.groups)
    if (result.error !== null) return result.error
    await loadGroup(id)
    return null
  }

  /** „Name ändern“, „Sichern“. */
  const renameGroup = (id: string, title: string) => manage(id, (g) => g.rename(id, title))
  /** The group's picture from the info sheet: the cropped square goes up with its face (`setPhoto`); the list reads again to show it. */
  async function setGroupPhoto(id: string, photo: Blob) {
    const error = await manage(id, (g) => g.setPhoto(id, photo))
    if (!error) void useInboxStore().load()
    return error
  }
  /** „Bild entfernen“. */
  async function removeGroupPhoto(id: string) {
    const error = await manage(id, (g) => g.removePhoto(id))
    if (!error) void useInboxStore().load()
    return error
  }
  /** „Mitglieder hinzufügen“: ids of her connections. */
  const addGroupMembers = (id: string, members: string[]) => manage(id, (g) => g.addMembers(id, members))
  /** „Aus der Gruppe entfernen“, confirmed. */
  const removeGroupMember = (id: string, memberId: string) => manage(id, (g) => g.removeMember(id, memberId))
  /** „Zum Admin machen“ / „Als Admin entfernen“. */
  const setGroupAdmin = (id: string, memberId: string, admin: boolean) => manage(id, (g) => g.setAdmin(id, memberId, admin))

  /**
   * Her mute of a group, from its info sheet (`set_group_mute`): null = sound on, 'infinity' = always, else an ISO time.
   * The info and Friends' row follow once the database has said yes. Resolves to the sentence when it did not work.
   */
  async function muteGroup(id: string, until: string | null): Promise<string | null> {
    const repo = api()
    const known = infos[id]
    if (!repo || known?.kind !== 'group') return SOMETHING_WRONG
    const result = await repo.groups.setMute(id, until)
    if (result.error !== null) return result.error
    const now = infos[id]
    if (now?.kind === 'group') infos[id] = { ...now, mutedUntil: until }
    useInboxStore().setGroupMuted(id, isMuted(until))
    return null
  }

  /** „Spoiler · Zum Lesen antippen“: she taps a veiled comment; its words and picture are shown (and the picture signed) from then on. */
  function reveal(itemKey: string) {
    revealed.add(itemKey)
  }

  return {
    conversationId,
    chapterId,
    key,
    chapterOpen,
    spoilerNext,
    reveal,
    status,
    error,
    info,
    direct,
    group,
    memberById,
    authorById,
    me,
    groupOf,
    loadGroup,
    leaveGroup,
    renameGroup,
    setGroupPhoto,
    removeGroupPhoto,
    addGroupMembers,
    removeGroupMember,
    setGroupAdmin,
    muteGroup,
    thread,
    items,
    readKey,
    offline,
    fresh,
    drafts,
    replyingTo,
    replyQuote,
    startReply,
    cancelReply,
    olderStatus,
    ownPhone,
    companions,
    loadCompanion,
    warm,
    queueState,
    open,
    close,
    loadOlder,
    catchUp,
    setVisible,
    attach,
    detach,
    send,
    sendBook,
    sendPhoto,
    sendVoice,
    sendGif,
    shareGif,
    react,
    sentAt,
    retry,
    mediaFailed,
    gifs,
    gifsConfigured,
    loadOwnPhone,
    savePhone,
    sharePhone,
    conversationWith,
  }
})
