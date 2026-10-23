import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, translateProfileError } from './profile'
import { voiceExtension, voiceMime } from '@fabkho/ui/pure/voice'
import { toMessageBook, type MessageBook, type MessageBookPayload, type MessageBookRow } from './bookMoment'
import { COVER_STORE_WAIT_MS } from './profile'
import { GROUP_RULES } from './groupErrors'
import type { GroupInfo } from './groups'

// -------------------------------------------------------------------- types

/** What a message is (spec 5). */
export const MESSAGE_KINDS = ['text', 'phone_share', 'system', 'media', 'book'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

/**
 * What a `media` message holds: a photo from her gallery, a GIF (KLIPY's, shown from KLIPY's own URL) or a
 * voice message (a recording, `@fabkho/ui/pure/voice`; the limits in `data/chatVoice.ts`).
 */
export type MediaKind = 'image' | 'gif' | 'voice'

/**
 * The picture of a `media` message. `path` is its object in the private bucket
 * `chat-media` (read it through `mediaUrls`); null once its sender deleted her
 * account (the picture went with her: show "Foto entfernt" / "GIF entfernt").
 * `url` is a GIF's address at KLIPY (`static*.klipy.com`), shown as it is: such a
 * message has a `url` and no `path` (older GIFs were copied to the bucket and
 * have a `path`). `width` / `height` in pixels, for the bubble's shape before it loads.
 *
 * A voice message (`kind: 'voice'`) has a `path` (null once she deleted her account: "Sprachnachricht
 * entfernt"), no picture (`width` / `height` 1), `durationMs` (what it plays for: the file itself often
 * cannot say) and `peaks`, the waveform (0 – 100 each; null when the sender's phone made none).
 * `durationMs` and `peaks` are null for a picture.
 */
export type MessageMedia = {
  kind: MediaKind
  path: string | null
  url: string | null
  width: number
  height: number
  durationMs: number | null
  peaks: number[] | null
}

/** A path in the bucket `covers` a book's cover is kept under. */
export const BOOK_COVER_PATH = /^books\/[0-9a-f]{32}\.(jpg|png|webp)$/

/** The private bucket of the chat's pictures. */
export const CHAT_MEDIA_BUCKET = 'chat-media'

/**
 * One message of a conversation, as the database stores it and as `message.new`
 * (realtime.ts) carries it.
 *
 * - `text`: `body` is what she wrote (trimmed, 1–2000 characters).
 * - `phone_share`: `body` is the number she shared, E.164 (`+4915123456789`),
 *   as it was at that moment (a snapshot); render it as a number card with
 *   "Anrufen" (`tel:`) and "Kopieren".
 * - `system`: `senderId` is null and `body` is a key; `systemText(body)` words it
 *   (`connected` → "Ihr seid jetzt verbunden.").
 *
 * A `text` or `phone_share` with `senderId` null was written by a member who
 * has since deleted her account (`isFromDeletedMember`): show it as hers,
 * signed "Gelöschtes Mitglied" (`DELETED_MEMBER_NAME`). Her shared number is
 * cleared then (`body` is ''), so a card with nothing to call.
 *
 * - `media`: a picture (`media`), `body` is ''.
 * - `book`: a book card (`book`: „Lese gerade“, „Gerade beendet“ or a passage; D10), `body` is her optional words.
 *
 * `clientId` is the id the sending device made up: match an optimistic bubble
 * to its row with it. `readAt` is set once the other member has read it.
 */
export type Message = {
  id: string
  conversationId: string
  senderId: string | null
  kind: MessageKind
  body: string
  clientId: string | null
  createdAt: string
  readAt: string | null
  /**
   * The message this one answers (#r10, "wie bei WhatsApp"), always one of the
   * same conversation; null when it answers nothing. Its sender's account may be
   * gone since, and the message itself may have been deleted — `set null` takes
   * the pointer with it, so a quote that cannot be resolved is a quote whose
   * message is gone.
   */
  replyTo: string | null
  /** The picture of a `media` message; null for any other kind. */
  media: MessageMedia | null
  /** The card of a `book` message (its `cover` the path in `covers`); null for any other kind. */
  book: MessageBook | null
  /**
   * A group's system line names people (`body` is the key: `group_added` …): who did it and to whom, as ids the app words
   * („Du“, „dich“, a name, „Gelöschtes Mitglied“ for a member who has gone). Null on every other message.
   */
  actorId: string | null
  subjectId: string | null
  /**
   * The Orga hid this group message (`messages.hidden_at`, D7). Everybody but its author gets it blank (the database blanks
   * `body`, the picture and the card), so the thread draws „Von der Orga ausgeblendet.“; the author still reads her words.
   */
  hidden: boolean
  /** The chapter of a buddy read this is a comment on (G11); null in the group chat and in a 1:1. */
  chapterId: string | null
  /** A comment marked „Spoiler“ (chapter comments only): veiled until she taps it. */
  spoiler: boolean
  /** The line `buddy_read_started` names its buddy read by this id (the title is the app's to look up); null on every other message. */
  buddyReadId: string | null
}

// The six reactions (`REACTIONS`, `ReactionEmoji`, `isReaction`) live in `./reactions`, shared with the Feed.
import { isReaction, REACTIONS, type ReactionEmoji } from './reactions'
export { isReaction, REACTIONS, type ReactionEmoji }

/** One member's reaction on one message. */
export type Reaction = { messageId: string; accountId: string; emoji: ReactionEmoji }

/** A page of a conversation, newest first. `hasMore`: there are older ones (page again with `before`). */
export type MessagePage = { messages: Message[]; hasMore: boolean }

/** What the app calls a member who deleted her account (#21), in the chat and in the inbox. */
export const DELETED_MEMBER_NAME = 'Gelöschtes Mitglied'

/** A message whose writer deleted her account: anonymised, but still the other side's. */
export function isFromDeletedMember(message: Pick<Message, 'senderId' | 'kind'>): boolean {
  return message.senderId === null && message.kind !== 'system'
}

/**
 * Who a 1:1 conversation is with: the chat's head. `departed`: she deleted her
 * account; `memberId` is null, `name` is "Gelöschtes Mitglied", there is no
 * photo, and the conversation is read-only (sending is refused): show it
 * without the composer and without a profile to open.
 */
export type DirectInfo = {
  kind: 'direct'
  conversationId: string
  memberId: string | null
  name: string
  /** Public URL of her photo, versioned; null → `initialsAvatar(name)` (or a neutral one when departed). */
  avatarUrl: string | null
  departed: boolean
  /** She is the host (Gastgeberin): a small label in the chat's head. */
  isHost: boolean
}

/** What a conversation is: a 1:1 (`DirectInfo`) or a group (`GroupInfo`, data/groups.ts). Both have `conversationId` and `name`. */
export type ConversationInfo = DirectInfo | GroupInfo

/** The longest text message (characters, after trimming). The database decides. */
export const MESSAGE_MAX = 2000
/** Messages per page (`conversation_messages`' default). */
export const MESSAGES_PER_PAGE = 50
/** How many messages one member may send per minute (texts and shared numbers together). */
export const MESSAGES_PER_MINUTE = 30

/** What a system message's key says. */
export const SYSTEM_TEXTS: Record<string, string> = {
  connected: 'Ihr seid jetzt verbunden.',
  // The host opened this conversation without a connection (host_open_conversation).
  host_opened: 'Die Gastgeberin hat dieses Gespräch begonnen.',
}

/** The sentence for a system message (its `body` is a key). */
export function systemText(key: string): string {
  return SYSTEM_TEXTS[key] ?? ''
}

// ------------------------------------------------------------- German errors

/**
 * Every refusal the chat and phone functions raise, keyed by the database's
 * exception message. Anything else (no connection, an expired session) is the
 * profile layer's sentence, so a member reads the same words everywhere.
 */
const RULES: Array<{ match: string; sentence: string }> = [
  { match: 'message_conversation_unavailable', sentence: 'Dieses Gespräch ist gerade nicht verfügbar.' },
  { match: 'message_empty', sentence: 'Schreib zuerst etwas.' },
  { match: 'message_book_invalid', sentence: 'Dieser Lesestand konnte nicht gesendet werden. Bitte prüf die Angaben.' },
  { match: 'message_too_long', sentence: 'Eine Nachricht darf höchstens 2000 Zeichen lang sein.' },
  {
    match: 'message_reply_unavailable',
    sentence: 'Auf diese Nachricht kannst du nicht antworten.',
  },
  {
    match: 'message_rate_limited',
    sentence: 'Du hast gerade sehr viele Nachrichten geschickt. Bitte warte einen Moment.',
  },
  {
    match: 'message_client_id_required',
    sentence: 'Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.',
  },
  {
    match: 'message_client_id_reused',
    sentence: 'Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.',
  },
  {
    match: 'phone_invalid',
    sentence: 'Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151 23456789.',
  },
  { match: 'phone_missing', sentence: 'Gib zuerst deine Telefonnummer ein, dann kannst du sie teilen.' },
  { match: 'host_only', sentence: 'Nur die Gastgeberin kann ein Gespräch ohne Verbindung beginnen.' },
  {
    match: 'host_profile_incomplete',
    sentence: 'Vervollständige zuerst dein Profil, dann kannst du anderen schreiben.',
  },
  { match: 'host_member_unavailable', sentence: 'Diesem Mitglied kannst du gerade nicht schreiben.' },
  // Photos and GIFs.
  { match: 'media_kind_unknown', sentence: 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_size_invalid', sentence: 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_path_invalid', sentence: 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_url_invalid', sentence: 'Das GIF konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_missing', sentence: 'Das Bild ist nicht angekommen. Bitte versuch es noch einmal.' },
  { match: 'media_type_invalid', sentence: 'Bitte schick ein Foto als JPEG, WebP oder PNG oder ein GIF.' },
  { match: 'exceeded the maximum allowed size', sentence: 'Das Bild ist zu groß. Es darf höchstens 2 MB haben.' },
  { match: 'mime type', sentence: 'Bitte schick ein Foto als JPEG, WebP oder PNG oder ein GIF.' },
  // Voice messages.
  { match: 'media_duration_invalid', sentence: 'Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_peaks_invalid', sentence: 'Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_too_large', sentence: 'Die Datei ist zu groß.' },
  { match: 'klipy_unavailable', sentence: 'KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.' },
]

/** German sentence for a refusal from the chat functions (send, read, page, phone). */
export function translateChatError(message: string): string {
  const m = message.toLowerCase()
  return (RULES.find((r) => m.includes(r.match)) ?? GROUP_RULES.find((r) => m.includes(r.match)))?.sentence ?? translateProfileError(message)
}

/**
 * The same refusals as they read for a recording (the picture sentences name a "Bild"): used by
 * `uploadVoice` and by `send_voice`'s answer.
 */
const VOICE_RULES: Array<{ match: string; sentence: string }> = [
  { match: 'media_path_invalid', sentence: 'Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.' },
  { match: 'media_missing', sentence: 'Die Sprachnachricht ist nicht angekommen. Bitte versuch es noch einmal.' },
  { match: 'media_type_invalid', sentence: 'Dieses Aufnahmeformat können wir nicht verschicken.' },
  { match: 'media_too_large', sentence: 'Die Aufnahme ist zu groß.' },
  { match: 'exceeded the maximum allowed size', sentence: 'Die Aufnahme ist zu groß.' },
  { match: 'mime type', sentence: 'Dieses Aufnahmeformat können wir nicht verschicken.' },
]

/** German sentence for a refusal about a voice message (falls back to `translateChatError`). */
export function translateVoiceError(message: string): string {
  const m = message.toLowerCase()
  return VOICE_RULES.find((r) => m.includes(r.match))?.sentence ?? translateChatError(message)
}

/** The keys `translateChatError` knows, for tests and parity docs. */
export const CHAT_ERROR_KEYS = RULES.map((r) => r.match)

// ------------------------------------------------------------------- rows

export type MessageRow = {
  id: string
  conversation_id: string
  sender_id: string | null
  kind: MessageKind
  body: string
  client_id: string | null
  created_at: string
  read_at: string | null
  reply_to?: string | null
  hidden_at?: string | null
  media_kind?: MediaKind | null
  media_path?: string | null
  media_url?: string | null
  media_width?: number | null
  media_height?: number | null
  media_duration_ms?: number | null
  media_peaks?: number[] | null
  book?: MessageBookRow | null
  actor_id?: string | null
  subject_id?: string | null
  chapter_id?: string | null
  spoiler?: boolean | null
  buddy_read_id?: string | null
}

/** A message row (RPC or `message.new` payload) as the app's `Message`. */
export function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    kind: row.kind,
    body: row.body,
    clientId: row.client_id,
    createdAt: row.created_at,
    readAt: row.read_at,
    replyTo: row.reply_to ?? null,
    media:
      row.kind === 'media' && row.media_kind
        ? {
            kind: row.media_kind,
            path: row.media_path ?? null,
            url: row.media_url ?? null,
            width: row.media_width ?? 1,
            height: row.media_height ?? 1,
            durationMs: row.media_duration_ms ?? null,
            peaks: row.media_peaks ?? null,
          }
        : null,
    book: row.kind === 'book' ? toMessageBook(row.book) : null,
    actorId: row.actor_id ?? null,
    subjectId: row.subject_id ?? null,
    hidden: row.hidden_at != null,
    chapterId: row.chapter_id ?? null,
    spoiler: row.spoiler === true,
    buddyReadId: row.buddy_read_id ?? null,
  }
}

/** How long a picture's signed URL is good for (seconds); a thread asks again after that. */
export const MEDIA_URL_SECONDS = 15 * 60

/** An image's type from its first bytes (GIF, WebP, PNG, JPEG). */
export function imageType(head: Uint8Array): string {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to))
  if (ascii(0, 4) === 'GIF8') return 'image/gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (head[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png'
  if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg'
  return 'application/octet-stream'
}

/** A fresh id for a message about to be sent; keep it with the job so a retry is the same message. */
export function newClientId(): string {
  return globalThis.crypto.randomUUID()
}

// ----------------------------------------------------------------- the calls

/** Where a send goes besides the conversation: a buddy read's chapter (G11), and whether it carries the „Spoiler“ mark. */
export type ChapterTarget = { chapterId?: string | null; spoiler?: boolean }

/** `send_*`'s chapter arguments; none for the group chat and the 1:1 (their older call stays as it was). */
function chapterArgs(where: ChapterTarget): Record<string, unknown> {
  if (!where.chapterId) return {}
  return { p_chapter: where.chapterId, p_spoiler: where.spoiler === true }
}

/**
 * One conversation (spec 4.4, #16, #17). Framework-free like `createProfile`.
 * Who may write where (the two members of a connected pair, visible to each
 * other), the length, the limit of 30 a minute and the idempotency are the
 * database's; this sends, reads back and turns refusals into German.
 *
 * Sending is idempotent on `clientId`: make one per message (`newClientId()`),
 * keep it with the queued job, and a retry after a lost answer resolves to the
 * same row instead of a second message.
 */
export function createChat(client: SupabaseClient) {
  const page = async (
    conversationId: string,
    args: { before?: string | null; after?: string | null; limit: number; chapterId?: string | null },
  ): Promise<Loaded<Message[]>> => {
    const { data, error } = await client.rpc('conversation_messages', {
      p_conversation: conversationId,
      p_before: args.before ?? null,
      p_limit: args.limit,
      p_after: args.after ?? null,
      p_chapter: args.chapterId ?? null,
    })
    if (error) {
      // A malformed id is no conversation either.
      if (error.code === '22P02') return failed(translateChatError('message_conversation_unavailable'))
      return failed(translateChatError(error.message))
    }
    return loaded((data as MessageRow[]).map(toMessage))
  }

  const single = async (
    rpc: string,
    args: Record<string, unknown>,
    translate: (message: string) => string = translateChatError,
  ): Promise<Loaded<Message>> => {
    const { data, error } = await client.rpc(rpc, args).single<MessageRow>()
    if (error || !data) {
      if (error?.code === '22P02') return failed(translateChatError('message_conversation_unavailable'))
      return failed(translate(error?.message ?? ''))
    }
    return loaded(toMessage(data))
  }

  return {
    /**
     * A page of messages, newest first: the newest `limit` (default 50), or
     * those older than `before` (the `createdAt` of the oldest she has).
     */
    async messages(
      conversationId: string,
      { before = null, limit = MESSAGES_PER_PAGE, chapterId = null }: { before?: string | null; limit?: number; chapterId?: string | null } = {},
    ): Promise<Loaded<MessagePage>> {
      // One more than asked tells whether there are older ones. `chapterId`: that chapter's comments instead of the chat.
      const result = await page(conversationId, { before, limit: limit + 1, chapterId })
      if (result.error !== null) return result
      return loaded({ messages: result.data.slice(0, limit), hasMore: result.data.length > limit })
    },

    /**
     * Everything newer than `after` (the `createdAt` of the newest she has),
     * oldest first: what she missed while the channel was down. Up to 200.
     */
    async messagesSince(conversationId: string, after: string, chapterId: string | null = null): Promise<Loaded<Message[]>> {
      const result = await page(conversationId, { after, limit: 200, chapterId })
      if (result.error !== null) return result
      return loaded([...result.data].reverse())
    },

    /**
     * Our server keeps the cover of a picked book once (Edge Function `books`, as for a Feed book post), and this resolves
     * to its path, or to null (the card then has none) when it takes longer than `COVER_STORE_WAIT_MS`. Done before the
     * job is queued, so the queue's job carries the path and a retry never asks again.
     */
    async keepCover(source: string): Promise<string | null> {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const answer = await Promise.race([
          client.functions.invoke<{ cover?: unknown }>('books', { body: { store: source } }),
          new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), COVER_STORE_WAIT_MS))),
        ])
        const path = answer?.data?.cover
        return typeof path === 'string' && BOOK_COVER_PATH.test(path) ? path : null
      } catch {
        return null
      } finally {
        clearTimeout(timer)
      }
    },

    /**
     * Posts a book card (`send_book`): `book` is `messageBookPayload(draft, cover)`, `body` her optional words. Idempotent
     * on `clientId` like `send`; `replyTo` is the message it answers.
     */
    sendBook(
      conversationId: string,
      book: MessageBookPayload,
      body: string,
      clientId: string,
      replyTo: string | null = null,
      where: ChapterTarget = {},
    ): Promise<Loaded<Message>> {
      return single('send_book', {
        p_conversation: conversationId,
        p_book: book,
        p_body: body,
        p_client_id: clientId,
        p_reply_to: replyTo,
        ...chapterArgs(where),
      })
    },

    /**
     * Posts a picture already in `chat-media` (a photo she uploaded with
     * `uploadPhoto`), or a GIF from KLIPY by its address (`send_gif`: the database
     * takes only KLIPY's own media hosts). Idempotent on `clientId` like `send`;
     * `replyTo` is the message it answers, as in `send`.
     */
    sendMedia(
      conversationId: string,
      media:
        | { kind: 'image' | 'gif'; path: string; width: number; height: number }
        | { kind: 'gif'; url: string; width: number; height: number }
        | { kind: 'voice'; path: string; durationMs: number; peaks: number[] | null },
      clientId: string,
      replyTo: string | null = null,
      where: ChapterTarget = {},
    ): Promise<Loaded<Message>> {
      if (media.kind === 'voice') {
        return single(
          'send_voice',
          {
            p_conversation: conversationId,
            p_path: media.path,
            p_duration_ms: Math.round(media.durationMs),
            p_peaks: media.peaks && media.peaks.length > 0 ? media.peaks.map((p) => Math.round(p)) : null,
            p_client_id: clientId,
            p_reply_to: replyTo,
            // Voice never goes into a thread (D20): the database refuses it with the key; the chat passes null.
            ...(where.chapterId ? { p_chapter: where.chapterId } : {}),
          },
          translateVoiceError,
        )
      }
      if ('url' in media) {
        return single('send_gif', {
          p_conversation: conversationId,
          p_url: media.url,
          p_width: Math.round(media.width),
          p_height: Math.round(media.height),
          p_client_id: clientId,
          p_reply_to: replyTo,
          ...chapterArgs(where),
        })
      }
      return single('send_media', {
        p_conversation: conversationId,
        p_kind: media.kind,
        p_path: media.path,
        p_width: Math.round(media.width),
        p_height: Math.round(media.height),
        p_client_id: clientId,
        p_reply_to: replyTo,
        ...chapterArgs(where),
      })
    },

    /**
     * Uploads a prepared photo (JPEG, WebP or a gallery GIF, ≤ 2 MB: `preparePhoto`
     * in `chatPhoto.ts`) into her folder of the conversation; resolves to its path.
     */
    async uploadPhoto(conversationId: string, photo: Blob): Promise<Loaded<string>> {
      const { data } = await client.auth.getSession()
      const me = data.session?.user.id
      if (!me) return failed(translateChatError('not_signed_in'))
      const type = photo.type === 'image/gif' || photo.type === 'image/webp' ? photo.type : 'image/jpeg'
      const ext = type === 'image/gif' ? 'gif' : type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${conversationId}/${me}/${newClientId()}.${ext}`
      const { error } = await client.storage
        .from(CHAT_MEDIA_BUCKET)
        .upload(path, photo, { contentType: type, upsert: false, cacheControl: '3600' })
      if (error) return failed(translateChatError(error.message))
      return loaded(path)
    },

    /**
     * Uploads a recording (`VoiceMime`, ≤ 3 MB) into her folder of the conversation under the
     * extension its type has; resolves to its path. The type is stored as it is (`audio/mp4`,
     * `audio/webm`, `audio/ogg`), without the codec.
     */
    async uploadVoice(conversationId: string, voice: Blob): Promise<Loaded<string>> {
      const { data } = await client.auth.getSession()
      const me = data.session?.user.id
      if (!me) return failed(translateChatError('not_signed_in'))
      const mime = voiceMime(voice.type)
      if (!mime) return failed(translateVoiceError('media_type_invalid'))
      const path = `${conversationId}/${me}/${newClientId()}.${voiceExtension(mime)}`
      const { error } = await client.storage
        .from(CHAT_MEDIA_BUCKET)
        .upload(path, voice, { contentType: mime, upsert: false, cacheControl: '3600' })
      if (error) return failed(translateVoiceError(error.message))
      return loaded(path)
    },

    /**
     * Short-lived URLs for pictures and recordings of her conversations (the bucket is private;
     * the database says who may read which). Paths it may not read are left out.
     */
    async mediaUrls(paths: string[]): Promise<Loaded<Record<string, string>>> {
      if (paths.length === 0) return loaded({})
      const { data, error } = await client.storage.from(CHAT_MEDIA_BUCKET).createSignedUrls(paths, MEDIA_URL_SECONDS)
      if (error) return failed(translateChatError(error.message))
      const urls: Record<string, string> = {}
      for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl
      return loaded(urls)
    },

    /**
     * Sends a text. `replyTo` is the message it answers (one of this
     * conversation, or null): the row comes back with its quote. Resolves to the
     * stored row (the same one again for a retried `clientId`).
     */
    send(conversationId: string, body: string, clientId: string, replyTo: string | null = null, where: ChapterTarget = {}): Promise<Loaded<Message>> {
      return single('send_message', {
        p_conversation: conversationId,
        p_body: body,
        p_client_id: clientId,
        p_reply_to: replyTo,
        ...chapterArgs(where),
      })
    },

    /**
     * One message of a conversation she is in, by id: the original of an answer
     * that is not in the page she has loaded. Null when there is no such message
     * (deleted meanwhile), or when it is not one of hers to read (a group's window
     * and block filter, a 1:1's parties: `conversation_message` applies both).
     */
    async message(id: string): Promise<Loaded<Message | null>> {
      const { data, error } = await client.rpc('conversation_message', { p_id: id }).maybeSingle<MessageRow>()
      if (error) {
        if (error.code === '22P02') return loaded(null)
        return failed(translateChatError(error.message))
      }
      return loaded(data ? toMessage(data) : null)
    },

    /**
     * Every reaction in the conversation she may see (a 1:1's two members, a group's
     * members inside her window and without the blocked). Read with the thread and
     * again after a gap in the live channel.
     */
    async reactions(conversationId: string, chapterId: string | null = null): Promise<Loaded<Reaction[]>> {
      const { data, error } = await client.rpc('conversation_reactions', { p_conversation: conversationId, p_chapter: chapterId })
      if (error) {
        if (error.code === '22P02') return failed(translateChatError('message_conversation_unavailable'))
        return failed(translateChatError(error.message))
      }
      const rows = (data ?? []) as Array<{ message_id: string; account_id: string; emoji: string }>
      return loaded(
        rows.filter((r) => isReaction(r.emoji)).map((r) => ({ messageId: r.message_id, accountId: r.account_id, emoji: r.emoji as ReactionEmoji })),
      )
    },

    /**
     * Her reaction on a message: `emoji` puts it there (replacing hers, if she
     * had one), null takes hers back. Refused (not her conversation, blocked,
     * banned, a member who left, a system line) as the database's sentence.
     */
    async react(messageId: string, accountId: string, emoji: ReactionEmoji | null): Promise<Loaded<null>> {
      const { error } =
        emoji === null
          ? await client.from('message_reactions').delete().eq('message_id', messageId).eq('account_id', accountId)
          : await client
              .from('message_reactions')
              .upsert({ message_id: messageId, account_id: accountId, emoji }, { onConflict: 'message_id,account_id' })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /**
     * She has seen the other member's messages up to `upTo` (default: now).
     * Resolves to how many were newly marked; her own are never touched.
     */
    async markRead(conversationId: string, upTo: string | null = null, chapterId: string | null = null): Promise<Loaded<number>> {
      const { data, error } = await client.rpc('mark_read', { p_conversation: conversationId, p_up_to: upTo, p_chapter: chapterId })
      if (error) return failed(translateChatError(error.message))
      return loaded(data as number)
    },

    /**
     * Who a 1:1 conversation is with (for the chat's head when opened by its id); a group is `createGroups(client).info`.
     * `departed` when she deleted her account: read it, never write into it.
     */
    async info(conversationId: string): Promise<Loaded<DirectInfo>> {
      const { data, error } = await client
        .rpc('conversation_info', { p_conversation: conversationId })
        .maybeSingle<{
          conversation_id: string
          member_id: string | null
          name: string | null
          avatar_path: string | null
          updated_at: string | null
          is_host: boolean
        }>()
      if (error && error.code !== '22P02') return failed(translateChatError(error.message))
      if (!data) return failed(translateChatError('message_conversation_unavailable'))
      const departed = data.member_id === null
      return loaded({
        kind: 'direct',
        conversationId: data.conversation_id,
        memberId: data.member_id,
        name: departed ? DELETED_MEMBER_NAME : (data.name ?? ''),
        avatarUrl:
          data.avatar_path ? avatarPublicUrl(client, data.avatar_path) : null,
        departed,
        isHost: data.is_host,
      })
    },

    /**
     * The host only ("Gratulieren", "Schreiben"): opens a conversation with a
     * member without a connection, or finds the one the two already have, and
     * resolves to its id. She writes into it with `send` like into any other;
     * the member answers there. Refused for everyone else ("Nur die
     * Gastgeberin …"), and for a member she cannot see, blocked either way
     * included ("Diesem Mitglied kannst du gerade nicht schreiben.").
     */
    async hostOpen(memberId: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('host_open_conversation', { p_member: memberId })
      if (error) {
        if (error.code === '22P02') return failed(translateChatError('host_member_unavailable'))
        return failed(translateChatError(error.message))
      }
      return loaded(data as string)
    },

    /**
     * "Nummer teilen": posts her stored number into this conversation only, as
     * it is now. Refused with "Gib zuerst deine Telefonnummer ein …" while none
     * is stored (`setPhone` first). Idempotent on `clientId` like `send`.
     */
    sharePhone(conversationId: string, clientId: string): Promise<Loaded<Message>> {
      return single('share_phone', { p_conversation: conversationId, p_client_id: clientId })
    },

    /**
     * Stores her number privately (never on the profile, never shown to anyone
     * until she shares it). German numbers may be typed as she knows them
     * (`0151 2345 6789`); resolves to the stored E.164 form. Blank or null
     * removes it (resolves to null); what she shared stays shared.
     */
    async setPhone(phone: string | null): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('set_phone', { p_phone: phone })
      if (error) return failed(translateChatError(error.message))
      return loaded((data as string | null) ?? null)
    },

    /** Her stored number (E.164), or null: to prefill the share dialog. */
    async getOwnPhone(): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('own_phone')
      if (error) return failed(translateChatError(error.message))
      return loaded((data as string | null) ?? null)
    },
  }
}

export type Chat = ReturnType<typeof createChat>
