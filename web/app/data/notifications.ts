import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/**
 * The chat's switches (#21), read by Web Push (#18) before it sends anything: requests, messages, accepts and, since G5,
 * `groups` („Nachrichten in Gruppen“: a group's message, being added, the invitation to a call's group; one group is
 * muted in the group, `set_group_mute`) and, since G12, `buddyReplies` („Antworten in Buddy-Reads“: the answer to her comment in a
 * chapter thread, `chapter_reply`).
 */
export const CHAT_NOTIFICATION_KINDS = ['requests', 'messages', 'accepts', 'groups', 'buddyReplies'] as const
/**
 * The Feed's six (docs/plans/feed.md, "Push"). On until she turns one off: comments on her posts, replies to her
 * comments, the end of her poll, the Orga's announcements. Off until she turns one on: reactions, a friend's new post.
 */
export const FEED_NOTIFICATION_KINDS = [
  'feedComments',
  'feedReplies',
  'feedReactions',
  'feedPollEnded',
  'feedPinned',
  'feedFriendPosts',
] as const
/**
 * The Orga's own: `orgaMail` (docs/plans/mail-fallback.md, "Telling the Orga": a push when the sign-in mail has trouble) and
 * `birthdays` („Geburtstage der Mitglieder“: a push at 08:00 when members have their birthday). Shown to admins only, on
 * until she turns it off; nobody else's is ever asked.
 */
export const ORGA_NOTIFICATION_KINDS = ['orgaMail', 'birthdays'] as const
export const NOTIFICATION_KINDS = [
  ...CHAT_NOTIFICATION_KINDS,
  ...FEED_NOTIFICATION_KINDS,
  ...ORGA_NOTIFICATION_KINDS,
] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

/** What each switch is called in the settings, in this order. */
export const NOTIFICATION_LABELS: Record<NotificationKind, string> = {
  requests: 'Neue Anfragen',
  messages: 'Neue Nachrichten',
  accepts: 'Angenommene Anfragen',
  groups: 'Nachrichten in Gruppen',
  buddyReplies: 'Antworten in Buddy-Reads',
  feedComments: 'Kommentare zu deinen Beiträgen',
  feedReplies: 'Antworten auf deine Kommentare',
  feedReactions: 'Reaktionen auf deine Beiträge',
  feedPollEnded: 'Umfrage beendet',
  feedPinned: 'Ankündigungen der Orga',
  feedFriendPosts: 'Neue Beiträge von Freunden',
  orgaMail: 'Probleme mit der Anmelde-Mail',
  birthdays: 'Geburtstage der Mitglieder',
}

/**
 * Her notification settings: each kind on (`true`) unless she turned it off (the Feed's reactions and friends' posts
 * are off until she turns them on). `updatedAt` is null while she has never changed anything.
 */
export type NotificationPrefs = Record<NotificationKind, boolean> & { updatedAt: string | null }

type PrefsRow = {
  requests: boolean
  messages: boolean
  accepts: boolean
  feed_comments: boolean
  feed_replies: boolean
  feed_reactions: boolean
  feed_poll_ended: boolean
  feed_pinned: boolean
  feed_friend_posts: boolean
  orga_mail: boolean
  groups: boolean
  buddy_replies: boolean
  birthdays: boolean
  updated_at: string | null
}

const toPrefs = (r: PrefsRow): NotificationPrefs => ({
  requests: r.requests,
  messages: r.messages,
  accepts: r.accepts,
  feedComments: r.feed_comments,
  feedReplies: r.feed_replies,
  feedReactions: r.feed_reactions,
  feedPollEnded: r.feed_poll_ended,
  feedPinned: r.feed_pinned,
  feedFriendPosts: r.feed_friend_posts,
  orgaMail: r.orga_mail,
  groups: r.groups,
  buddyReplies: r.buddy_replies,
  birthdays: r.birthdays,
  updatedAt: r.updated_at,
})

// ----------------------------------------------------------------- the calls

/**
 * The notification toggles in the settings (spec 4.5, #21). Framework-free
 * like `createProfile`. Private to her: nobody else reads them, not even an
 * admin. A toggle sends only its own switch, so two devices changing different
 * switches never undo each other.
 */
export function createNotificationPrefs(client: SupabaseClient) {
  return {
    /** Her settings; the defaults for a member who never changed them. */
    async get(): Promise<Loaded<NotificationPrefs>> {
      const { data, error } = await client.rpc('get_notification_prefs').single<PrefsRow>()
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      return loaded(toPrefs(data))
    },

    /** Changes the switches given (the others stay); resolves to all of them as they are now. */
    async set(changes: Partial<Record<NotificationKind, boolean>>): Promise<Loaded<NotificationPrefs>> {
      const { data, error } = await client
        .rpc('set_notification_prefs', {
          p_requests: changes.requests ?? null,
          p_messages: changes.messages ?? null,
          p_accepts: changes.accepts ?? null,
          p_feed_comments: changes.feedComments ?? null,
          p_feed_replies: changes.feedReplies ?? null,
          p_feed_reactions: changes.feedReactions ?? null,
          p_feed_poll_ended: changes.feedPollEnded ?? null,
          p_feed_pinned: changes.feedPinned ?? null,
          p_feed_friend_posts: changes.feedFriendPosts ?? null,
          p_orga_mail: changes.orgaMail ?? null,
          p_groups: changes.groups ?? null,
          p_buddy_replies: changes.buddyReplies ?? null,
          p_birthdays: changes.birthdays ?? null,
        })
        .single<PrefsRow>()
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      return loaded(toPrefs(data))
    },
  }
}

export type NotificationPrefsRepository = ReturnType<typeof createNotificationPrefs>
