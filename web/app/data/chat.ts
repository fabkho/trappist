import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/** What a message is (spec 5). */
export const MESSAGE_KINDS = ['text', 'phone_share', 'system'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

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
}

/** A page of a conversation, newest first. `hasMore`: there are older ones (page again with `before`). */
export type MessagePage = { messages: Message[]; hasMore: boolean }

/** What the app calls a member who deleted her account (#21), in the chat and in the inbox. */
export const DELETED_MEMBER_NAME = 'Gelöschtes Mitglied'

/** A message whose writer deleted her account: anonymised, but still the other side's. */
export function isFromDeletedMember(message: Pick<Message, 'senderId' | 'kind'>): boolean {
  return message.senderId === null && message.kind !== 'system'
}

/**
 * Who a conversation is with: the chat's head. `departed`: she deleted her
 * account; `memberId` is null, `name` is "Gelöschtes Mitglied", there is no
 * photo, and the conversation is read-only (sending is refused): show it
 * without the composer and without a profile to open.
 */
export type ConversationInfo = {
  conversationId: string
  memberId: string | null
  name: string
  /** Public URL of her photo, versioned; null → `initialsAvatar(memberId, name)` (or a neutral one when departed). */
  avatarUrl: string | null
  departed: boolean
  /** She is the host (Gastgeberin): a small label in the chat's head. */
  isHost: boolean
}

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
  { match: 'message_too_long', sentence: 'Eine Nachricht darf höchstens 2000 Zeichen lang sein.' },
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
]

/** German sentence for a refusal from the chat functions (send, read, page, phone). */
export function translateChatError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateProfileError(message)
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
  }
}

/** A fresh id for a message about to be sent; keep it with the job so a retry is the same message. */
export function newClientId(): string {
  return globalThis.crypto.randomUUID()
}

// ----------------------------------------------------------------- the calls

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
    args: { before?: string | null; after?: string | null; limit: number },
  ): Promise<Loaded<Message[]>> => {
    const { data, error } = await client.rpc('conversation_messages', {
      p_conversation: conversationId,
      p_before: args.before ?? null,
      p_limit: args.limit,
      p_after: args.after ?? null,
    })
    if (error) {
      // A malformed id is no conversation either.
      if (error.code === '22P02') return failed(translateChatError('message_conversation_unavailable'))
      return failed(translateChatError(error.message))
    }
    return loaded((data as MessageRow[]).map(toMessage))
  }

  const single = async (rpc: string, args: Record<string, unknown>): Promise<Loaded<Message>> => {
    const { data, error } = await client.rpc(rpc, args).single<MessageRow>()
    if (error || !data) {
      if (error?.code === '22P02') return failed(translateChatError('message_conversation_unavailable'))
      return failed(translateChatError(error?.message ?? ''))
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
      { before = null, limit = MESSAGES_PER_PAGE }: { before?: string | null; limit?: number } = {},
    ): Promise<Loaded<MessagePage>> {
      // One more than asked tells whether there are older ones.
      const result = await page(conversationId, { before, limit: limit + 1 })
      if (result.error !== null) return result
      return loaded({ messages: result.data.slice(0, limit), hasMore: result.data.length > limit })
    },

    /**
     * Everything newer than `after` (the `createdAt` of the newest she has),
     * oldest first: what she missed while the channel was down. Up to 200.
     */
    async messagesSince(conversationId: string, after: string): Promise<Loaded<Message[]>> {
      const result = await page(conversationId, { after, limit: 200 })
      if (result.error !== null) return result
      return loaded([...result.data].reverse())
    },

    /** Sends a text. Resolves to the stored row (the same one again for a retried `clientId`). */
    send(conversationId: string, body: string, clientId: string): Promise<Loaded<Message>> {
      return single('send_message', { p_conversation: conversationId, p_body: body, p_client_id: clientId })
    },

    /**
     * She has seen the other member's messages up to `upTo` (default: now).
     * Resolves to how many were newly marked; her own are never touched.
     */
    async markRead(conversationId: string, upTo: string | null = null): Promise<Loaded<number>> {
      const { data, error } = await client.rpc('mark_read', { p_conversation: conversationId, p_up_to: upTo })
      if (error) return failed(translateChatError(error.message))
      return loaded(data as number)
    },

    /**
     * Who the conversation is with (for the chat's head when opened by its id).
     * `departed` when she deleted her account: read it, never write into it.
     */
    async info(conversationId: string): Promise<Loaded<ConversationInfo>> {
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
        conversationId: data.conversation_id,
        memberId: data.member_id,
        name: departed ? DELETED_MEMBER_NAME : (data.name ?? ''),
        avatarUrl:
          data.avatar_path && data.updated_at ? avatarPublicUrl(client, data.avatar_path, data.updated_at) : null,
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
