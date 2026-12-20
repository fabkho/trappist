import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import {
  COLD_START_RESYNC_MS,
  subscribeTopic,
  type ChannelLike,
  type ChannelStatus,
  type RealtimeLike,
  type TopicChannel,
  type TopicHandlers,
} from '#layers/chat/app/utils/liveChannel'
import type { ConnectionState } from './connections'
import { isReaction, toMessage, type Message, type MessageRow, type ReactionEmoji } from './chat'

// -------------------------------------------------------------------- types

/**
 * Everything live arrives on one private channel per member, `member:<her id>`
 * (spec 4.4, #15, #16). The database sends it (Broadcast from triggers) and
 * decides what each event says; only she may join her topic (Realtime
 * Authorization) and nobody may send on it but the database.
 *
 * - `message.new`: a message in one of her conversations, hers included (her
 *   other devices; match an optimistic bubble by `clientId`).
 * - `message.read`: `readerId` has read the other member's messages in
 *   `conversationId` up to `upTo` (inclusive). From the other member: her
 *   bubbles up to then are read. From herself (another device): her unread
 *   count there drops.
 * - `message.reaction`: `accountId` put `emoji` on a message in one of her
 *   conversations (null: took hers back). Both members get it, her own
 *   included (her other devices). Never pushed.
 * - `feed.new`: a new post she may read (not hers): `postId`, its author and `visibility`. The Feed shows a
 *   pill „Neue Beiträge“ and reads page 1 when she taps it; nothing is inserted under her thumb.
 * - `feed.comment`: somebody commented on a post of hers, or on one she commented on: `postId`. An open post page
 *   reads its comments again.
 * - `group.changed`: a group she is in (or was just taken out of) changed: its members, name, picture, roles. Read
 *   `group_info` again; for a group she is no longer in, her list drops the row (read the inbox again).
 * - `group.invitation`: her invitation to a call's group appeared or lapsed (the author made the group, opened or closed it, or she
 *   said „Ich bin dabei“ on another device): Friends reads the inbox again, the tab's dot the summary. No words in it.
 * - `message.hidden`: the Orga hid (`hidden: true`) or showed again one message of a group she may read (D7). It carries no
 *   words: a hide is blanked where the message is loaded (not her own), a show reads that one message again.
 * - `chapter.message.new` / `chapter.message.reaction` / `chapter.message.read` (G11): a comment in a buddy read's chapter, its
 *   reactions, and her own cursor in that chapter (other devices of hers only). Never `message.*`: those are the chat's, so a
 *   client that does not know chapters never sees a comment. The payloads carry `chapter_id`.
 * - `buddy_read.changed`: a buddy read of one of her groups changed (chapters, status, somebody's marker): read it again.
 * - `inbox.changed`: her connection with `memberId` now reads `state` (as
 *   `createConnections().state()` would say): a new request, an accept (the
 *   conversation exists by then), a withdrawn one. Only sent when her own view
 *   changed, so a decline never reaches the member who asked.
 * - `conversation.state`: her own pin/hide of one conversation changed (D2): the resulting `pinned` and `hidden`.
 */
export type RealtimeEvent =
  | { type: 'message.new'; message: Message }
  | { type: 'message.read'; conversationId: string; readerId: string; upTo: string; readAt: string }
  | { type: 'message.reaction'; conversationId: string; messageId: string; accountId: string; emoji: ReactionEmoji | null }
  | { type: 'inbox.changed'; memberId: string; state: ConnectionState }
  | { type: 'group.changed'; conversationId: string }
  | { type: 'group.invitation'; postId: string; conversationId: string }
  | { type: 'chapter.message.new'; message: Message }
  | { type: 'chapter.message.read'; conversationId: string; chapterId: string; readerId: string; upTo: string; readAt: string }
  | { type: 'chapter.message.reaction'; conversationId: string; chapterId: string; messageId: string; accountId: string; emoji: ReactionEmoji | null }
  | { type: 'buddy_read.changed'; buddyReadId: string; conversationId: string }
  | { type: 'message.hidden'; conversationId: string; messageId: string; senderId: string | null; hidden: boolean }
  | { type: 'feed.new'; postId: string; authorId: string; visibility: 'all' | 'friends' }
  | { type: 'feed.comment'; postId: string }
  | { type: 'conversation.state'; conversationId: string; pinned: boolean; hidden: boolean }

// The channel's mechanics (status, resync, the cold start) live in the chat layer; these are the names this app uses.
export { COLD_START_RESYNC_MS }
export type { ChannelStatus }
export type MemberChannelHandlers = TopicHandlers<RealtimeEvent>
export type MemberChannel = TopicChannel

/** Her private topic. */
export const memberTopic = (memberId: string) => `member:${memberId}`

// ----------------------------------------------------------------- payloads

type ReadPayload = { conversation_id: string; reader_id: string; up_to: string; read_at: string }
type InboxPayload = { member_id: string; state: ConnectionState }
type FeedNewPayload = { post_id: string; author_id: string; visibility: 'all' | 'friends' }
type ReactionPayload = { conversation_id: string; message_id: string; account_id: string; emoji: string | null }

/** A broadcast payload as a typed event; null for anything this layer does not know. */
export function toRealtimeEvent(event: string, payload: unknown): RealtimeEvent | null {
  if (!payload || typeof payload !== 'object') return null
  switch (event) {
    case 'message.new':
      return { type: 'message.new', message: toMessage(payload as MessageRow) }
    case 'message.read': {
      const p = payload as ReadPayload
      return {
        type: 'message.read',
        conversationId: p.conversation_id,
        readerId: p.reader_id,
        upTo: p.up_to,
        readAt: p.read_at,
      }
    }
    case 'message.reaction': {
      const p = payload as ReactionPayload
      if (p.emoji !== null && !isReaction(p.emoji)) return null
      return {
        type: 'message.reaction',
        conversationId: p.conversation_id,
        messageId: p.message_id,
        accountId: p.account_id,
        emoji: p.emoji,
      }
    }
    case 'chapter.message.new': {
      const message = toMessage(payload as MessageRow)
      return message.chapterId ? { type: 'chapter.message.new', message } : null
    }
    case 'chapter.message.read': {
      const p = payload as ReadPayload & { chapter_id?: unknown }
      if (typeof p.chapter_id !== 'string') return null
      return { type: 'chapter.message.read', conversationId: p.conversation_id, chapterId: p.chapter_id, readerId: p.reader_id, upTo: p.up_to, readAt: p.read_at }
    }
    case 'chapter.message.reaction': {
      const p = payload as ReactionPayload & { chapter_id?: unknown }
      if (typeof p.chapter_id !== 'string' || (p.emoji !== null && !isReaction(p.emoji))) return null
      return {
        type: 'chapter.message.reaction',
        conversationId: p.conversation_id,
        chapterId: p.chapter_id,
        messageId: p.message_id,
        accountId: p.account_id,
        emoji: p.emoji,
      }
    }
    case 'buddy_read.changed': {
      const p = payload as { buddy_read_id?: unknown; conversation_id?: unknown }
      if (typeof p.buddy_read_id !== 'string' || typeof p.conversation_id !== 'string') return null
      return { type: 'buddy_read.changed', buddyReadId: p.buddy_read_id, conversationId: p.conversation_id }
    }
    case 'group.changed': {
      const p = payload as { conversation_id?: unknown }
      if (typeof p.conversation_id !== 'string') return null
      return { type: 'group.changed', conversationId: p.conversation_id }
    }
    case 'group.invitation': {
      const p = payload as { post_id?: unknown; conversation_id?: unknown }
      if (typeof p.post_id !== 'string' || typeof p.conversation_id !== 'string') return null
      return { type: 'group.invitation', postId: p.post_id, conversationId: p.conversation_id }
    }
    case 'message.hidden': {
      const p = payload as { conversation_id?: unknown; message_id?: unknown; sender_id?: unknown; hidden?: unknown }
      if (typeof p.conversation_id !== 'string' || typeof p.message_id !== 'string' || typeof p.hidden !== 'boolean') return null
      return {
        type: 'message.hidden',
        conversationId: p.conversation_id,
        messageId: p.message_id,
        senderId: typeof p.sender_id === 'string' ? p.sender_id : null,
        hidden: p.hidden,
      }
    }
    case 'conversation.state': {
      const p = payload as { conversation_id?: unknown; pinned?: unknown; hidden?: unknown }
      if (typeof p.conversation_id !== 'string' || typeof p.pinned !== 'boolean' || typeof p.hidden !== 'boolean') return null
      return { type: 'conversation.state', conversationId: p.conversation_id, pinned: p.pinned, hidden: p.hidden }
    }
    case 'inbox.changed': {
      const p = payload as InboxPayload
      return { type: 'inbox.changed', memberId: p.member_id, state: p.state }
    }
    case 'feed.new': {
      const p = payload as FeedNewPayload
      if (typeof p.post_id !== 'string' || (p.visibility !== 'all' && p.visibility !== 'friends')) return null
      return { type: 'feed.new', postId: p.post_id, authorId: p.author_id, visibility: p.visibility }
    }
    case 'feed.comment': {
      const p = payload as { post_id?: unknown }
      if (typeof p.post_id !== 'string') return null
      return { type: 'feed.comment', postId: p.post_id }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------- subscribe

/** supabase-js behind the layer's small `RealtimeLike` (`setAuth` lives on `client.realtime`). */
const adaptClient = (client: SupabaseClient): RealtimeLike => ({
  setAuth: () => client.realtime.setAuth(),
  channel: (topic, opts) => client.channel(topic, opts) as unknown as ChannelLike,
  removeChannel: (channel) => client.removeChannel(channel as unknown as RealtimeChannel),
})

/**
 * Joins the signed-in member's private channel. One per signed-in device is
 * enough: the inbox, the tab dot and an open chat all listen to it. Call it
 * after sign-in with her own id (anybody else's is refused) and `unsubscribe()`
 * on sign-out.
 */
export function subscribeToMember(client: SupabaseClient, memberId: string, handlers: MemberChannelHandlers): MemberChannel {
  return subscribeTopic(adaptClient(client), memberTopic(memberId), toRealtimeEvent, handlers)
}
