import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { avatarPublicUrl } from './profile'
import { isReaction, type ReactionEmoji } from './reactions'
import { translateSafetyError, type Report } from './safety'

// -------------------------------------------------------------------- types

/** Who sees a post: every member (`all`, never the public web) or the author's connections (`friends`). The database enforces it. */
export const FEED_VISIBILITIES = ['all', 'friends'] as const
export type FeedVisibility = (typeof FEED_VISIBILITIES)[number]
export const isFeedVisibility = (value: unknown): value is FeedVisibility =>
  typeof value === 'string' && (FEED_VISIBILITIES as readonly string[]).includes(value)

/** The Feed's two views: everybody's posts, or only her friends' (and her own). */
export type FeedFilter = 'all' | 'friends'

/** The longest post (characters, after trimming). The database decides. */
export const FEED_BODY_MAX = 2000
/** How many posts come in a page; the database caps it at 50. */
export const FEED_PAGE_SIZE = 20
/** How many posts one member may write in 24 hours. The database counts. */
export const FEED_POSTS_PER_DAY = 20
/** The longest reason the Orga gives for hiding a post. */
export const FEED_REASON_MAX = 500

/** One post as the Feed draws it (F1: text only). */
export type FeedPost = {
  id: string
  authorId: string
  /** Null only for an author whose profile is gone (never in practice: her posts go with her). */
  authorName: string
  /** Public URL of her photo, versioned; null → `initialsAvatar`. */
  avatarUrl: string | null
  kind: 'text'
  visibility: FeedVisibility
  body: string
  createdAt: string
  /** Set once the text was changed: „bearbeitet“. */
  editedAt: string | null
  pinned: boolean
  /** Hidden by the Orga: only its author still reads it, with the note. */
  hidden: boolean
  /** Hers. */
  mine: boolean
  /** She may change the text (her own, not hidden). */
  canEdit: boolean
  myReaction: ReactionEmoji | null
  /** How many members chose each emoji (only reactors she may see). */
  reactions: Partial<Record<ReactionEmoji, number>>
}

/** Where the next page starts: the last post of this one. */
export type FeedCursor = { createdAt: string; id: string }

/** Who reacted with what, for the sheet behind a post's reactions. */
export type FeedReactor = {
  memberId: string
  name: string
  avatarUrl: string | null
  emoji: ReactionEmoji
  createdAt: string
}

// ------------------------------------------------------------- German errors

/**
 * Every refusal the Feed's functions raise, keyed by the database's exception message, with the German
 * sentence. Anything else (no connection, an expired session) is the profile layer's sentence. A post she may
 * not read and one that is gone read the same: nothing tells her which.
 */
export const FEED_ERRORS = {
  feed_post_unavailable: 'Diesen Beitrag gibt es nicht mehr.',
  feed_post_hidden: 'Die Orga hat diesen Beitrag ausgeblendet. Du kannst ihn nicht mehr ändern.',
  feed_not_allowed: 'Der Feed öffnet sich, sobald dein Profil vollständig ist.',
  feed_author_hidden: 'Solange dein Profil für Mitglieder ausgeblendet ist, kannst du nichts posten.',
  feed_body_empty: 'Schreib erst etwas, bevor du es teilst.',
  feed_body_too_long: 'Dein Beitrag darf höchstens 2000 Zeichen lang sein.',
  feed_rate_limited: 'Du hast in den letzten 24 Stunden schon 20 Beiträge geteilt. Versuch es morgen wieder.',
  feed_kind_invalid: 'Diese Art von Beitrag gibt es noch nicht.',
  feed_visibility_invalid: 'Bitte wähle, wer deinen Beitrag sieht.',
  feed_filter_invalid: 'Diese Ansicht gibt es nicht.',
  feed_pin_needs_all: 'Angepinnt werden nur Beiträge für „Alle“, die nicht ausgeblendet sind.',
  feed_reason_too_long: 'Der Grund darf höchstens 500 Zeichen lang sein.',
  admin_only: 'Das kann nur die Orga.',
  report_post_unavailable: 'Diesen Beitrag gibt es nicht mehr.',
} as const satisfies Record<string, string>
export type FeedError = keyof typeof FEED_ERRORS

/** German sentence for a refusal from the Feed's functions. */
export function translateFeedError(message: string): string {
  const m = message.toLowerCase()
  const key = (Object.keys(FEED_ERRORS) as FeedError[]).find((k) => m.includes(k))
  return key ? FEED_ERRORS[key] : translateSafetyError(message)
}

/** The keys `translateFeedError` knows, for tests and parity docs. */
export const FEED_ERROR_KEYS = Object.keys(FEED_ERRORS) as FeedError[]

// ------------------------------------------------------------------- rows

export type FeedPostRow = {
  id: string
  author_id: string
  author_name: string | null
  author_avatar_path: string | null
  author_updated_at: string | null
  kind: 'text'
  visibility: FeedVisibility
  body: string | null
  created_at: string
  edited_at: string | null
  pinned: boolean
  hidden: boolean
  mine: boolean
  can_edit: boolean
  my_reaction: string | null
  reactions: Record<string, number> | null
}

/** A post row (`feed_post`, `feed_page`, `feed_pinned`) as the app's `FeedPost`. */
export function toFeedPost(client: SupabaseClient, row: FeedPostRow): FeedPost {
  const reactions: FeedPost['reactions'] = {}
  for (const [emoji, count] of Object.entries(row.reactions ?? {})) {
    if (isReaction(emoji) && count > 0) reactions[emoji] = count
  }
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name ?? '',
    avatarUrl:
      row.author_avatar_path && row.author_updated_at
        ? avatarPublicUrl(client, row.author_avatar_path, row.author_updated_at)
        : null,
    kind: row.kind,
    visibility: row.visibility,
    body: row.body ?? '',
    createdAt: row.created_at,
    editedAt: row.edited_at,
    pinned: row.pinned,
    hidden: row.hidden,
    mine: row.mine,
    canEdit: row.can_edit,
    myReaction: isReaction(row.my_reaction) ? row.my_reaction : null,
    reactions,
  }
}

/** How many reactions a post has altogether. */
export const reactionTotal = (post: Pick<FeedPost, 'reactions'>): number =>
  Object.values(post.reactions).reduce((sum, n) => sum + (n ?? 0), 0)

/** The emoji of a post's reactions, the most chosen first (ties: the bar's order), at most `limit`. */
export function topReactions(post: Pick<FeedPost, 'reactions'>, order: readonly ReactionEmoji[], limit = 3): ReactionEmoji[] {
  return order
    .filter((e) => (post.reactions[e] ?? 0) > 0)
    .sort((a, b) => (post.reactions[b] ?? 0) - (post.reactions[a] ?? 0))
    .slice(0, limit)
}

/** The post with her reaction put there (or taken back with null), counts moved with it. Pure: the store keeps both. */
export function withReaction(post: FeedPost, emoji: ReactionEmoji | null): FeedPost {
  if (post.myReaction === emoji) return post
  const reactions = { ...post.reactions }
  if (post.myReaction) {
    const left = (reactions[post.myReaction] ?? 1) - 1
    if (left > 0) reactions[post.myReaction] = left
    else delete reactions[post.myReaction]
  }
  if (emoji) reactions[emoji] = (reactions[emoji] ?? 0) + 1
  return { ...post, myReaction: emoji, reactions }
}

/** The cursor after a page (null for an empty one). */
export const cursorAfter = (posts: FeedPost[]): FeedCursor | null => {
  const last = posts[posts.length - 1]
  return last ? { createdAt: last.createdAt, id: last.id } : null
}

/** A post id for a retried write: the database returns the first post for the same one. */
export function newPostId(): string {
  return globalThis.crypto.randomUUID()
}

// ----------------------------------------------------------------- the calls

/**
 * The Feed (docs/plans/feed.md, wave F1). Framework-free like `createChat`. Every rule is the database's: who sees
 * a post (`feed_posts` policy: „Alle“ = every member, „Nur Freunde“ = her connections, read at the time of reading;
 * a block hides both ways), the order (newest first, keyset), the limits, who may edit, pin or hide. This layer
 * sends, reads back and words the refusals.
 */
export function createFeed(client: SupabaseClient) {
  const act = async (fn: string, args: Record<string, unknown>): Promise<Done> => {
    const { error } = await client.rpc(fn, args)
    if (error) return refusedWith(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
    return done()
  }

  const post = async (id: string): Promise<Loaded<FeedPost>> => {
    const { data, error } = await client.rpc('feed_post', { p_id: id })
    if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
    return loaded(toFeedPost(client, data as FeedPostRow))
  }

  return {
    /** A page of the stream, newest first, starting after `cursor`. The pinned post is not in it (`pinned`). */
    async page(
      filter: FeedFilter,
      cursor: FeedCursor | null = null,
      limit = FEED_PAGE_SIZE,
    ): Promise<Loaded<FeedPost[]>> {
      const { data, error } = await client.rpc('feed_page', {
        p_filter: filter,
        p_before: cursor?.createdAt ?? null,
        p_before_id: cursor?.id ?? null,
        p_limit: limit,
      })
      if (error) return failed(translateFeedError(error.message))
      return loaded(((data ?? []) as FeedPostRow[]).map((row) => toFeedPost(client, row)))
    },

    /** The pinned announcement, if she may see it. */
    async pinned(): Promise<Loaded<FeedPost | null>> {
      const { data, error } = await client.rpc('feed_pinned')
      if (error) return failed(translateFeedError(error.message))
      return loaded(data ? toFeedPost(client, data as FeedPostRow) : null)
    },

    /** One post (the detail page, a push tap). A post she may not read reads like one that is gone. */
    post,

    /** Posts `body` for `visibility`. Idempotent on `clientId`. Resolves to the new post. */
    async create(clientId: string, visibility: FeedVisibility, body: string): Promise<Loaded<FeedPost>> {
      const { data, error } = await client.rpc('create_post', {
        p_client_id: clientId,
        p_kind: 'text',
        p_visibility: visibility,
        p_body: body,
      })
      if (error) return failed(translateFeedError(error.message))
      return post(data as string)
    },

    /** Changes the text of her post. Resolves to when it was edited, null when the text was the same. */
    async edit(id: string, body: string): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('edit_post', { p_id: id, p_body: body })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded((data as string | null) ?? null)
    },

    /** Deletes her post for good. */
    remove(id: string): Promise<Done> {
      return act('delete_post', { p_id: id })
    },

    /**
     * Her reaction on a post: `emoji` puts it there (replacing hers), null takes hers back. The table is written
     * directly, as the chat's reactions are; the policies ask whether she may read the post.
     */
    async react(postId: string, accountId: string, emoji: ReactionEmoji | null): Promise<Loaded<null>> {
      const { error } =
        emoji === null
          ? await client.from('feed_reactions').delete().eq('post_id', postId).eq('account_id', accountId)
          : await client
              .from('feed_reactions')
              .upsert({ post_id: postId, account_id: accountId, emoji }, { onConflict: 'post_id,account_id' })
      if (error) return failed(translateFeedError(error.message))
      return loaded(null)
    },

    /** Who reacted with what, newest first (only reactors she may see). */
    async reactors(postId: string): Promise<Loaded<FeedReactor[]>> {
      const { data, error } = await client.rpc('post_reactions', { p_post: postId })
      if (error) return failed(translateFeedError(error.message))
      const rows = (data ?? []) as Array<{
        account_id: string
        name: string | null
        avatar_path: string | null
        updated_at: string | null
        emoji: string
        created_at: string
      }>
      return loaded(
        rows
          .filter((r) => isReaction(r.emoji))
          .map((r) => ({
            memberId: r.account_id,
            name: r.name ?? '',
            avatarUrl: r.avatar_path && r.updated_at ? avatarPublicUrl(client, r.avatar_path, r.updated_at) : null,
            emoji: r.emoji as ReactionEmoji,
            createdAt: r.created_at,
          })),
      )
    },

    /** Reports a post she may read to the Orga (the chat's reasons and limit). She cannot read it back. */
    async report(postId: string, { reason, note = null }: Report): Promise<Done> {
      const { error } = await client.rpc('report_feed_item', { p_post: postId, p_reason: reason, p_note: note })
      if (error) return refusedWith(translateFeedError(error.code === '22P02' ? 'report_post_unavailable' : error.message))
      return done()
    },

    // ------------------------------------------------------------- the Orga's

    /** Pins a post for everyone (replacing the one before). Only „Alle“ posts, not hidden. */
    pin(id: string): Promise<Done> {
      return act('pin_post', { p_id: id })
    },
    unpin(id: string): Promise<Done> {
      return act('unpin_post', { p_id: id })
    },
    /** Hides a post: only its author still reads it, with the note. Logged. */
    hide(id: string, reason: string | null = null): Promise<Done> {
      return act('admin_hide_post', { p_id: id, p_reason: reason })
    },
    unhide(id: string): Promise<Done> {
      return act('admin_unhide_post', { p_id: id })
    },
    /** Deletes any post for good. Logged. */
    adminDelete(id: string): Promise<Done> {
      return act('admin_delete_post', { p_id: id })
    },
  }
}

export type Feed = ReturnType<typeof createFeed>
