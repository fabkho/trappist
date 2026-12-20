import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, coverPublicUrl } from './profile'
import { bookPreview, toMessageBook, type MessageBookRow } from './bookMoment'
import { DELETED_MEMBER_NAME, systemText, translateChatError, type MediaKind, type MessageKind } from './chat'
import { signGroupPhotos, toGroupRow, type GroupFace, type GroupInboxRow, type GroupLastMessage } from './groups'
import { systemLine } from '../copy/groups'

// -------------------------------------------------------------------- types

/**
 * One conversation in the inbox (spec 4.4, #15), newest activity first. The
 * last message is already worded for the row: `preview` is the text itself, the
 * system line ("Ihr seid jetzt verbunden.") or, for a shared number,
 * "Telefonnummer geteilt" (the number itself never goes into the list).
 */
export type InboxDirect = {
  kind: 'direct'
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
  /** She pinned the conversation above the rest (`set_conversation_pin`). */
  pinned: boolean
  /** She hid the conversation (`hide_conversation`); a new message brings it back. */
  hidden: boolean
}

/**
 * A group in the same list (docs/plans/groups.md, § UI): the row has the shape of a 1:1 row, with the title where her
 * name stands (`name`, so `byLatestMessage` orders both) and its picture, its book's cover or two members' faces in the
 * face slot. `lastMessage.preview` already carries „Mira: “ before somebody else's line (the screen adds „Du: “ for hers,
 * as for a 1:1) or is the system line's sentence („Mira hat dich hinzugefügt.“).
 */
export type InboxGroup = {
  kind: 'group'
  conversationId: string
  name: string
  /** The group's own picture: the signed URL of its 256 px face; null without one. */
  photoUrl: string | null
  /** A call's group: its book's cover as a URL. */
  bookCover: string | null
  /** Two members other than her, the longest in the group: the pair of faces. */
  faces: GroupFace[]
  memberCount: number
  lastMessage: InboxDirect['lastMessage']
  /** What the last line is made of, so a live message can replace it and word it again (`groupPreview`). */
  last: GroupLastMessage | null
  /** The database counts to 100 (`GROUP_UNREAD_CAP`); show „99+“ from there on (`unreadCapped`). */
  unread: number
  /** Her mute has not run out: the row keeps its count, the tab's dot does not count it. */
  muted: boolean
  /** She pinned the group above the rest (`set_conversation_pin`). */
  pinned: boolean
  /** A community's chat is `'public'`; anything unknown or absent reads as `'private'`. */
  visibility: 'private' | 'public'
}

/** One row of the chat list: a 1:1 or a group. Both have `conversationId`, `name`, `lastMessage` and `unread`. */
export type InboxConversation = InboxDirect | InboxGroup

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

/**
 * A call's group she is invited to and has not answered (docs/plans/groups.md, D24, mock g17): a row beside the waiting
 * requests with the book's cover, „Mira hat einen Gruppenchat für „Effi Briest“ eröffnet.“, „Beitreten“ and „Nicht jetzt“.
 */
export type InboxInvitation = {
  postId: string
  conversationId: string
  /** The group's name (the book's title). */
  title: string
  bookTitle: string
  bookCover: string | null
  authorId: string
  authorName: string
  authorAvatarUrl: string | null
  createdAt: string
}

export type Inbox = {
  conversations: InboxConversation[]
  incoming: InboxRequest[]
  outgoing: InboxRequest[]
  /** The call's open invitations, newest first; they light the tab's dot like a request until she answers. */
  invitations: InboxInvitation[]
  /** Sum of `unread` over all conversations. */
  unreadTotal: number
}

/** The tab dot's counts. `hasNews`: something unread or a request waiting for her. */
export type InboxSummary = {
  unreadTotal: number
  unreadConversations: number
  incomingRequests: number
  /** A call's group she is invited to and has not answered. */
  openInvitations: number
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

/** What a hidden message reads as (D7), in the thread and in the inbox: `copy/safety.ts` words it the same. */
export const HIDDEN_BY_ORGA = 'Von der Orga ausgeblendet.'

/**
 * One line for a group's row from what the last line is made of: a system line is worded from its people („Mira hat dich
 * hinzugefügt.“, `me` says who is „du“), somebody else's line gets „Mira: “ in front (a member who has gone:
 * „Gelöschtes Mitglied: “), hers is the line alone (the screen puts „Du: “ before it, as in a 1:1).
 */
export function groupPreview(last: GroupLastMessage, me: string | null, visibility: 'private' | 'public' = 'private'): string {
  if (last.kind === 'system') {
    const line = systemLine(
      last.body ?? '',
      { actor: { id: last.actorId, name: last.actorName }, subject: { id: last.subjectId, name: last.subjectName } },
      me,
      null,
      visibility,
    )
    return line
  }
  // The Orga hid it: the thread says the same where the message was, with no name in front (its author reads her own words).
  if (last.hidden && !last.mine) return HIDDEN_BY_ORGA
  const text = messagePreview(last.kind, last.body, last.mediaKind, last.book)
  if (last.mine) return text
  return `${last.senderName?.trim() || DELETED_MEMBER_NAME}: ${text}`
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
  kind?: 'direct'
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
  /** D3: she pinned this 1:1 (`conversation_states.pinned_at`). Absent in older payloads reads as false. */
  pinned?: boolean
  /** D3: she hid this 1:1 (`conversation_states.hidden_at`). Absent in older payloads reads as false. */
  hidden?: boolean
}

/** A group row of `inbox()` with the fields D3/D4 add beside what `toGroupRow` reads. */
type GroupListRow = GroupInboxRow & {
  pinned?: boolean
  hidden?: boolean
  /** D4: `'public'` for a community's chat; validated on mapping. */
  visibility?: unknown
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

const isGroupRow = (c: ConversationRow | GroupListRow): c is GroupListRow => c.kind === 'group'
const isDirectRow = (c: ConversationRow | GroupListRow): c is ConversationRow => c.kind !== 'group'

type InvitationRow = {
  post_id: string
  conversation_id: string
  title: string
  book_title: string | null
  book_cover: string | null
  author_id: string
  author_name: string | null
  author_avatar_path: string | null
  author_updated_at: string | null
  created_at: string
}

type InboxRow = {
  conversations: Array<ConversationRow | GroupListRow>
  incoming: RequestRow[]
  outgoing: RequestRow[]
  invitations?: InvitationRow[]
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

  const groupConversation = (c: GroupListRow, me: string | null): InboxGroup => {
    const g = toGroupRow(c, { avatar: url as (path: string) => string, cover: (path) => coverPublicUrl(client, path) })
    return {
      kind: 'group',
      conversationId: g.conversationId,
      name: g.title,
      photoUrl: g.photoUrl,
      bookCover: g.bookCover,
      faces: g.faces,
      memberCount: g.memberCount,
      lastMessage: g.last ? { kind: g.last.kind, preview: groupPreview(g.last, me, c.visibility === 'public' ? 'public' : 'private'), at: g.last.at, mine: g.last.mine } : null,
      last: g.last,
      unread: g.unread,
      muted: g.muted,
      pinned: c.pinned === true,
      visibility: c.visibility === 'public' ? 'public' : 'private',
    }
  }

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
      // Her id for „du“ in a group's system line: read from the session only when there is a group.
      const hasGroup = row.conversations.some(isGroupRow)
      const me = hasGroup ? ((await client.auth.getSession()).data.session?.user.id ?? null) : null
      // The faces of all her groups' pictures, signed in one call.
      const photos = await signGroupPhotos(client, row.conversations.filter(isGroupRow).flatMap((c) => (c.photo_path ? [c.photo_path] : [])))
      const withPhoto = (g: InboxGroup, c: GroupListRow): InboxGroup => ({ ...g, photoUrl: (c.photo_path && photos[c.photo_path]) || null })
      return loaded({
        conversations: [
        ...row.conversations.filter(isDirectRow).map((c) => ({
          kind: 'direct' as const,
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
          pinned: c.pinned === true,
          hidden: c.hidden === true,
        })),
        ...row.conversations.filter(isGroupRow).map((c) => withPhoto(groupConversation(c, me), c)),
        ] satisfies InboxConversation[],
        incoming: row.incoming.map(request),
        outgoing: row.outgoing.map(request),
        invitations: (row.invitations ?? []).map((i) => ({
          postId: i.post_id,
          conversationId: i.conversation_id,
          title: i.title,
          bookTitle: i.book_title ?? i.title,
          bookCover: i.book_cover ? coverPublicUrl(client, i.book_cover) : null,
          authorId: i.author_id,
          authorName: i.author_name ?? '',
          authorAvatarUrl: i.author_avatar_path && i.author_updated_at ? avatarPublicUrl(client, i.author_avatar_path, i.author_updated_at) : null,
          createdAt: i.created_at,
        })),
        unreadTotal: row.unread_total,
      })
    },

    /** Just the counts (cheaper than `inbox()`), for the tab dot. */
    async summary(): Promise<Loaded<InboxSummary>> {
      const { data, error } = await client.rpc('inbox_summary').single<{
        unread_total: number
        unread_conversations: number
        incoming_requests: number
        open_invitations?: number
      }>()
      if (error || !data) return failed(translateChatError(error?.message ?? ''))
      return loaded({
        unreadTotal: data.unread_total,
        unreadConversations: data.unread_conversations,
        incomingRequests: data.incoming_requests,
        openInvitations: data.open_invitations ?? 0,
        hasNews: data.unread_total > 0 || data.incoming_requests > 0 || (data.open_invitations ?? 0) > 0,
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
