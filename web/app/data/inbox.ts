import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl } from './profile'
import { bookPreview, toMessageBook, type MessageBookRow } from './bookMoment'
import { DELETED_MEMBER_NAME, systemText, translateChatError, type MediaKind, type MessageKind } from './chat'

// -------------------------------------------------------------------- types

/**
 * One conversation in the inbox (spec 4.4, #15), newest activity first. The
 * last message is already worded for the row: `preview` is the text itself, the
 * system line ("Ihr seid jetzt verbunden.") or, for a shared number,
 * "Telefonnummer geteilt" (the number itself never goes into the list).
 */
export type InboxConversation = {
  conversationId: string
  /** Null when she deleted her account (`departed`). */
  memberId: string | null
  /** Her name, or "Gelöschtes Mitglied" when `departed`. */
  name: string
  /** She is the host (Gastgeberin); the conversation may have no connection behind it. */
  isHost: boolean
  /** Public URL of her photo, versioned; null → `initialsAvatar(name)` (a neutral one when departed). */
  avatarUrl: string | null
  /**
   * She deleted her account (#21): the conversation stays, read-only, her
   * messages anonymised. No profile to open, no composer in the chat.
   */
  departed: boolean
  lastMessage: {
    kind: MessageKind
    /** One line for the row; the screen prefixes "Du: " when `mine`. */
    preview: string
    /** ISO timestamp of the last message. */
    at: string
    /** She sent it herself. */
    mine: boolean
  } | null
  /** Messages from the other member she has not read yet. */
  unread: number
}

/**
 * A pending request, either way. Incoming ones are answered with
 * `createConnections(client).respond(connectionId, accept)`, outgoing ones
 * ("Angefragt") taken back with `.withdraw(connectionId)`. A declined request
 * stays outgoing for the member who asked (a decline is never revealed) and
 * disappears for the member who declined.
 */
export type InboxRequest = {
  connectionId: string
  memberId: string
  name: string
  avatarUrl: string | null
  city: string
  /** She is the host (Gastgeberin). */
  isHost: boolean
  /** ISO timestamp the request was made. */
  requestedAt: string
}

export type Inbox = {
  conversations: InboxConversation[]
  incoming: InboxRequest[]
  outgoing: InboxRequest[]
  /** Sum of `unread` over all conversations. */
  unreadTotal: number
}

/** The tab dot's counts. `hasNews`: something unread or a request waiting for her. */
export type InboxSummary = {
  unreadTotal: number
  unreadConversations: number
  incomingRequests: number
  hasNews: boolean
}

/** What a shared number reads as in the inbox list. */
export const PHONE_SHARED_PREVIEW = 'Telefonnummer geteilt'
/** What a picture or a recording reads as in the inbox list (never a thumbnail). */
export const MEDIA_PREVIEW: Record<MediaKind, string> = { image: 'Foto', gif: 'GIF', voice: 'Sprachnachricht' }

/** One line for the inbox row from the last message's kind and body (and its picture's kind). */
export function messagePreview(
  kind: MessageKind,
  body: string | null,
  media: MediaKind | null = null,
  book: Parameters<typeof bookPreview>[0] = null,
): string {
  if (kind === 'phone_share') return PHONE_SHARED_PREVIEW
  // A book card reads „Lesestand: Middlemarch, S. 120“ (`bookPreview`); a row without its card (the list's own read does
  // not carry it yet) is just „Lesestand“.
  if (kind === 'book') return bookPreview(book)
  if (kind === 'media') return MEDIA_PREVIEW[media ?? 'image']
  if (kind === 'system') return systemText(body ?? '')
  return (body ?? '').replace(/\s+/g, ' ').trim()
}

/** What the chat list's order needs of a row: her name, and when it last had something to say. */
export type ChatOrder = { name: string; lastMessage: { at: string } | null }

/** When a row last had something to say, in milliseconds; null: no message yet (or an unreadable time). */
function lastAt(row: ChatOrder): number | null {
  const time = row.lastMessage ? Date.parse(row.lastMessage.at) : Number.NaN
  return Number.isNaN(time) ? null : time
}

/**
 * The chat list's one order (owner's round r10, „wie bei WhatsApp“): every
 * conversation by its last message — hers, the other's, or the system line of a
 * fresh connection — newest first. A chat a message arrives in therefore moves
 * to the top of the one list; there is no unread group beside it.
 *
 * A conversation without any message yet has nothing to be newest by: it stands
 * below all of them, by name (German). That is the app's own choice — what the
 * database keeps for such a row is the moment its connection was accepted, and
 * the order it gave them was by that.
 *
 * The database's time carries microseconds, which a `Date` drops: two rows in
 * the same millisecond fall back to the string, which sorts right within one
 * format. `Array.prototype.sort` is stable, so everything else keeps the order
 * it came in (the database's: `last_message_at` desc, then the conversation id).
 */
export function byLatestMessage(a: ChatOrder, b: ChatOrder): number {
  const at = lastAt(a)
  const bt = lastAt(b)
  if (at === null || bt === null) {
    if (at !== null) return -1
    if (bt !== null) return 1
    return a.name.localeCompare(b.name, 'de')
  }
  if (at !== bt) return bt - at
  const aAt = a.lastMessage!.at
  const bAt = b.lastMessage!.at
  return aAt < bAt ? 1 : aAt > bAt ? -1 : 0
}

// ------------------------------------------------------------------- rows

type ConversationRow = {
  conversation_id: string
  member_id: string | null
  name: string | null
  avatar_path: string | null
  updated_at: string | null
  is_host: boolean
  departed: boolean
  last_message_at: string
  last_kind: MessageKind | null
  last_body: string | null
  last_media_kind?: MediaKind | null
  /** The card of a last message of kind `book` (`messages.book`), when the list's read carries it. */
  last_book?: MessageBookRow | null
  last_at: string | null
  last_mine: boolean
  unread: number
}

type RequestRow = {
  connection_id: string
  member_id: string
  name: string
  avatar_path: string | null
  updated_at: string
  city: string
  is_host: boolean
  requested_at: string
}

type InboxRow = {
  conversations: ConversationRow[]
  incoming: RequestRow[]
  outgoing: RequestRow[]
  unread_total: number
}

// ----------------------------------------------------------------- the calls

/**
 * The inbox tab (spec 4.4, #15): conversations by last activity and pending
 * requests both ways, in one call, plus the counts for the tab dot. Framework-
 * free like `createProfile`. Live updates come from `realtime.ts`
 * (`message.new`, `message.read`, `inbox.changed`); after one, either patch the
 * store or call `inbox()` again.
 */
export function createInbox(client: SupabaseClient) {
  const url = (path: string | null) =>
    path ? avatarPublicUrl(client, path) : null

  const request = (r: RequestRow): InboxRequest => ({
    connectionId: r.connection_id,
    memberId: r.member_id,
    name: r.name,
    avatarUrl: url(r.avatar_path),
    city: r.city,
    isHost: r.is_host,
    requestedAt: r.requested_at,
  })

  return {
    async inbox(): Promise<Loaded<Inbox>> {
      const { data, error } = await client.rpc('inbox')
      if (error || !data) return failed(translateChatError(error?.message ?? ''))
      const row = data as InboxRow
      return loaded({
        conversations: row.conversations.map((c) => ({
          conversationId: c.conversation_id,
          memberId: c.member_id,
          name: c.departed ? DELETED_MEMBER_NAME : (c.name ?? ''),
          isHost: c.is_host,
          avatarUrl: c.avatar_path ? url(c.avatar_path) : null,
          departed: c.departed,
          lastMessage:
            c.last_kind && c.last_at
              ? {
                  kind: c.last_kind,
                  preview: messagePreview(c.last_kind, c.last_body, c.last_media_kind ?? null, toMessageBook(c.last_book)),
                  at: c.last_at,
                  mine: c.last_mine,
                }
              : null,
          unread: c.unread,
        })),
        incoming: row.incoming.map(request),
        outgoing: row.outgoing.map(request),
        unreadTotal: row.unread_total,
      })
    },

    /** Just the counts (cheaper than `inbox()`), for the tab dot. */
    async summary(): Promise<Loaded<InboxSummary>> {
      const { data, error } = await client.rpc('inbox_summary').single<{
        unread_total: number
        unread_conversations: number
        incoming_requests: number
      }>()
      if (error || !data) return failed(translateChatError(error?.message ?? ''))
      return loaded({
        unreadTotal: data.unread_total,
        unreadConversations: data.unread_conversations,
        incomingRequests: data.incoming_requests,
        hasNews: data.unread_total > 0 || data.incoming_requests > 0,
      })
    },

    /**
     * The conversation with `memberId` ("Nachricht" in the profile sheet), or
     * null when there is none: not connected, and not opened by the host.
     */
    async conversationWith(memberId: string): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('conversation_with', { p_member: memberId })
      if (error) {
        if (error.code === '22P02') return loaded(null)
        return failed(translateChatError(error.message))
      }
      return loaded((data as string | null) ?? null)
    },
  }
}

export type InboxRepository = ReturnType<typeof createInbox>
