import { GROUP_RULES } from './groupErrors'
import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { avatarPublicUrl } from './profile'
import { isReaction, type ReactionEmoji } from './reactions'
import { translateSafetyError, type Report } from './safety'
import {
  POLL_COVER_PATH,
  pollPayload,
  toFeedPoll,
  toFeedPollVoters,
  type FeedPoll,
  type FeedPollRow,
  type FeedPollVoterGroup,
  type FeedPollVoterRow,
  type PollDraft,
} from './feedPoll'
import {
  bookPayload,
  toFeedBook,
  toFeedBookJoiners,
  toBuddyGroupPreview,
  type BuddyGroupPreview,
  type BuddyGroupPreviewRow,
  type BookDraft,
  type FeedBook,
  type FeedBookJoiner,
  type FeedBookJoinerRow,
  type FeedBookRow,
} from './feedBook'
import { COVER_STORE_WAIT_MS } from './profile'

export * from './feedPoll'
export * from './feedBook'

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
/** The longest comment (characters, after trimming). The database decides. */
export const FEED_COMMENT_MAX = 1000
/** How many comments one member may write in 24 hours. The database counts. */
export const FEED_COMMENTS_PER_DAY = 100

/** How many photos a post may hold. The database decides. */
export const FEED_IMAGES_MAX = 4
/** The private bucket of a post's photos (read through signed URLs: the database says who may read which). */
export const FEED_MEDIA_BUCKET = 'feed-media'
/** How long a photo's signed URL is good for (seconds); the store asks again once it is older than `FEED_MEDIA_FRESH_MS`. */
export const FEED_MEDIA_URL_SECONDS = 15 * 60
export const FEED_MEDIA_FRESH_MS = 10 * 60 * 1000

/** One photo of a post: its object in `feed-media`, its size and whether it is a still or a GIF from her gallery. */
export type FeedImage = {
  path: string
  width: number
  height: number
  kind: 'image' | 'gif'
}

/** The kinds of a post this build knows (F1 text, F3 image, F4 poll, F5 book). */
export type FeedKind = 'text' | 'image' | 'poll' | 'book'

/** One post as the Feed draws it (a text, or photos with an optional caption). */
export type FeedPost = {
  id: string
  authorId: string
  /** Null only for an author whose profile is gone (never in practice: her posts go with her). */
  authorName: string
  /** Public URL of her photo, versioned; null → `initialsAvatar`. */
  avatarUrl: string | null
  kind: FeedKind
  visibility: FeedVisibility
  /** The text, or the caption of a photo post (may be empty there). */
  body: string
  /** One to four photos in order for a photo post, none for a text. */
  images: FeedImage[]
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
  /** The comments she sees under it (tombstones and what she may not read not counted). */
  commentCount: number
  /** The poll of a poll post (wave F4): the question lives here, `body` is empty. Null for the other kinds. */
  poll: FeedPoll | null
  /** The book of a book post (r10-feed-book): the book, its status and what that adds; `body` is her optional words. Null for the other kinds. */
  book: FeedBook | null
}

/**
 * One comment, or a reply under one (`replies` is empty for a reply: one level only). A tombstone (`deleted`) has no
 * author and no text: it reads „Kommentar gelöscht“ and keeps the replies in place. One the Orga hid (`hidden`) carries
 * its text only for its author.
 */
export type FeedComment = {
  id: string
  /** The top-level comment a reply hangs under; null for a top-level comment. */
  parentId: string | null
  /** Null for a tombstone. */
  authorId: string | null
  authorName: string
  /** Public URL of her photo, versioned; null → `initialsAvatar`. */
  avatarUrl: string | null
  /** Empty for a tombstone, for a hidden one that is not hers, and for a GIF alone. */
  body: string
  /** A GIF from KLIPY (wave F3): its address and size; null for words only, a tombstone, a hidden comment of another. */
  gif: FeedGif | null
  createdAt: string
  /** Set once the text was changed: „bearbeitet“. */
  editedAt: string | null
  deleted: boolean
  hidden: boolean
  mine: boolean
  canEdit: boolean
  /** Hers, or any under her own post. */
  canDelete: boolean
  replies: FeedComment[]
}


/** A GIF in a comment: KLIPY's address (the phone loads it from there) and its size. */
export type FeedGif = { url: string; width: number; height: number }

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
  feed_author_hidden: 'Solange dein Profil für Mitglieder ausgeblendet ist, kannst du nichts posten, kommentieren oder reagieren.',
  feed_body_empty: 'Schreib erst etwas, bevor du es teilst.',
  feed_body_too_long: 'Dein Beitrag darf höchstens 2000 Zeichen lang sein.',
  feed_poll_invalid: 'Diese Umfrage konnte nicht geteilt werden. Bitte prüf deine Eingaben.',
  feed_poll_question_invalid: 'Schreib eine Frage mit höchstens 300 Zeichen.',
  feed_poll_options_invalid: 'Eine Umfrage hat zwei bis sechs verschiedene Antworten.',
  feed_poll_end_invalid: 'Wähle ein Ende in der Zukunft: frühestens in 5 Minuten, spätestens 30 Tage nach dem Beitrag.',
  feed_poll_closed: 'Diese Umfrage ist beendet.',
  feed_poll_voted: 'Du hast schon abgestimmt. Eine Stimme lässt sich nicht mehr ändern.',
  feed_poll_choice: 'Wähle mindestens eine Antwort aus.',
  feed_poll_single: 'Bei dieser Umfrage zählt nur eine Antwort.',
  feed_poll_locked: 'Seit der ersten Stimme lässt sich die Umfrage nicht mehr ändern, nur früher beenden.',
  feed_poll_not_author: 'Nur wer die Umfrage gestellt hat, sieht, wer was gewählt hat.',
  feed_book_invalid: 'Dieser Buch-Beitrag konnte nicht geteilt werden. Bitte wähle das Buch noch einmal.',
  feed_book_progress_invalid: 'Prüf die Seitenzahlen: Du kannst nicht weiter sein als das Buch lang ist.',
  feed_book_rating_invalid: 'Gib 1 bis 5 Sterne und ein Urteil mit höchstens 140 Zeichen an.',
  feed_book_date_invalid: 'Wähle einen Starttag ab gestern, höchstens ein Jahr voraus.',
  feed_book_quote_invalid: 'Schreib eine Stelle mit höchstens 400 Zeichen.',
  feed_book_own: 'Du liest bei deinem eigenen Aufruf ohnehin mit.',
  feed_rate_limited: 'Du hast in den letzten 24 Stunden schon 20 Beiträge geteilt. Versuch es morgen wieder.',
  feed_kind_invalid: 'Diese Art von Beitrag gibt es noch nicht.',
  feed_images_invalid: 'Ein Fotobeitrag hat ein bis vier Fotos.',
  feed_image_invalid: 'Eines der Fotos konnte nicht geteilt werden. Bitte wähle es noch einmal aus.',
  feed_image_missing: 'Eines der Fotos ist nicht angekommen. Bitte versuch es noch einmal.',
  feed_image_upload_failed: 'Ein Foto konnte nicht hochgeladen werden. Bitte versuch es noch einmal.',
  feed_visibility_invalid: 'Bitte wähle, wer deinen Beitrag sieht.',
  feed_filter_invalid: 'Diese Ansicht gibt es nicht.',
  feed_pin_needs_all: 'Angepinnt werden nur Beiträge für „Alle“, die nicht ausgeblendet sind.',
  feed_reason_too_long: 'Der Grund darf höchstens 500 Zeichen lang sein.',
  feed_comment_unavailable: 'Diesen Kommentar gibt es nicht mehr.',
  feed_comment_hidden: 'Die Orga hat diesen Kommentar ausgeblendet. Du kannst ihn nicht mehr ändern.',
  feed_comment_empty: 'Schreib erst etwas, bevor du es abschickst.',
  feed_comment_media_invalid: 'Das GIF konnte nicht geschickt werden. Bitte wähle ein anderes.',
  feed_comment_too_long: 'Dein Kommentar darf höchstens 1000 Zeichen lang sein.',
  feed_comment_rate_limited: 'Du hast in den letzten 24 Stunden schon 100 Kommentare geschrieben. Versuch es morgen wieder.',
  feed_comment_parent_invalid: 'Auf diesen Kommentar kannst du nicht mehr antworten.',
  feed_client_id_missing: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  admin_only: 'Das kann nur die Orga.',
  report_post_unavailable: 'Diesen Beitrag gibt es nicht mehr.',
  report_comment_unavailable: 'Diesen Kommentar gibt es nicht mehr.',
  report_target_invalid: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
} as const satisfies Record<string, string>
export type FeedError = keyof typeof FEED_ERRORS

/** German sentence for a refusal from the Feed's functions. */
export function translateFeedError(message: string): string {
  const m = message.toLowerCase()
  const key = (Object.keys(FEED_ERRORS) as FeedError[]).find((k) => m.includes(k))
  if (key) return FEED_ERRORS[key]
  return GROUP_RULES.find((rule) => m.includes(rule.match))?.sentence ?? translateSafetyError(message)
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
  kind: FeedKind
  visibility: FeedVisibility
  body: string | null
  images?: FeedImage[] | null
  created_at: string
  edited_at: string | null
  pinned: boolean
  hidden: boolean
  mine: boolean
  can_edit: boolean
  my_reaction: string | null
  reactions: Record<string, number> | null
  comment_count?: number | null
  poll?: FeedPollRow | null
  book?: FeedBookRow | null
}

export type FeedCommentRow = {
  id: string
  parent_id: string | null
  author_id: string | null
  author_name: string | null
  author_avatar_path: string | null
  author_updated_at: string | null
  body: string | null
  media_url?: string | null
  media_width?: number | null
  media_height?: number | null
  created_at: string
  edited_at: string | null
  deleted: boolean
  hidden: boolean
  mine: boolean
  can_edit: boolean
  can_delete: boolean
  replies?: FeedCommentRow[] | null
}

/** The photos of a row, in order, as the app draws them; anything the database would not send is left out. */
export function toFeedImages(rows: FeedImage[] | null | undefined): FeedImage[] {
  return (rows ?? [])
    .filter((i) => typeof i.path === 'string' && i.width > 0 && i.height > 0)
    .map((i) => ({ path: i.path, width: i.width, height: i.height, kind: i.kind === 'gif' ? 'gif' : 'image' }))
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
      row.author_avatar_path
        ? avatarPublicUrl(client, row.author_avatar_path)
        : null,
    kind: row.kind,
    visibility: row.visibility,
    body: row.body ?? '',
    images: toFeedImages(row.images),
    createdAt: row.created_at,
    editedAt: row.edited_at,
    pinned: row.pinned,
    hidden: row.hidden,
    mine: row.mine,
    canEdit: row.can_edit,
    myReaction: isReaction(row.my_reaction) ? row.my_reaction : null,
    reactions,
    commentCount: row.comment_count ?? 0,
    poll: toFeedPoll(client, row.poll),
    book: toFeedBook(client, row.book),
  }
}

/** A comment row (`feed_comments`) as the app's `FeedComment`, replies and all. */
export function toFeedComment(client: SupabaseClient, row: FeedCommentRow): FeedComment {
  return {
    id: row.id,
    parentId: row.parent_id,
    authorId: row.author_id,
    authorName: row.author_name ?? '',
    avatarUrl:
      row.author_avatar_path
        ? avatarPublicUrl(client, row.author_avatar_path)
        : null,
    body: row.body ?? '',
    gif: row.media_url && row.media_width && row.media_height ? { url: row.media_url, width: row.media_width, height: row.media_height } : null,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deleted: row.deleted,
    hidden: row.hidden,
    mine: row.mine,
    canEdit: row.can_edit,
    canDelete: row.can_delete,
    replies: (row.replies ?? []).map((reply) => toFeedComment(client, reply)),
  }
}

/** How many comments and replies a thread holds, tombstones left out (what the post says is the database's count). */
export const commentTotal = (comments: FeedComment[]): number =>
  comments.reduce((sum, c) => sum + (c.deleted ? 0 : 1) + c.replies.filter((r) => !r.deleted).length, 0)

/**
 * Where a reply goes when she answers `target`: a top-level comment is its own parent; a reply hangs under the same
 * top-level comment and names the reply it answers (`replyToId`). The text starts with „@Name“ (`mentionFor`).
 */
export function replyTargetFor(
  target: FeedComment,
  parent: FeedComment | null,
): { parentId: string; replyToId: string | null; name: string } {
  const isReply = target.parentId !== null
  return {
    parentId: isReply ? (parent?.id ?? target.parentId!) : target.id,
    replyToId: isReply ? target.id : null,
    name: target.authorName,
  }
}

/** „@Anna “ for a reply to a reply (the first name; the text is all that is stored of it). */
export const mentionFor = (name: string): string => {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first ? `@${first} ` : ''
}

/** A comment id for a retried write: the database returns the first comment for the same one. */
export function newCommentId(): string {
  return globalThis.crypto.randomUUID()
}

/** The comment with a changed text (her edit, before the database's answer). Pure. */
export function withCommentBody(comments: FeedComment[], id: string, body: string, editedAt: string): FeedComment[] {
  const change = (c: FeedComment): FeedComment => (c.id === id ? { ...c, body, editedAt } : { ...c, replies: c.replies.map(change) })
  return comments.map(change)
}

/** The thread without a comment (her delete, before the database's answer): with replies it becomes a tombstone. */
export function withoutComment(comments: FeedComment[], id: string): FeedComment[] {
  const out: FeedComment[] = []
  for (const c of comments) {
    if (c.id === id) {
      if (c.replies.length > 0) out.push({ ...c, deleted: true, body: '', gif: null, authorId: null, authorName: '', avatarUrl: null, mine: false, canEdit: false, canDelete: false })
      continue
    }
    const replies = c.replies.filter((r) => r.id !== id)
    // A tombstone whose last reply went goes with it.
    if (c.deleted && replies.length === 0 && c.replies.length > 0) continue
    out.push(replies.length === c.replies.length ? c : { ...c, replies })
  }
  return out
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
 * The Feed (docs/plans/feed.md, waves F1 and F2). Framework-free like `createChat`. Every rule is the database's: who sees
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

  /** Our server keeps the cover of a picked book once (Edge Function `books`); its path, or null (the option then has none). */
  const keepCover = async (source: string): Promise<string | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const answer = await Promise.race([
        client.functions.invoke<{ cover?: unknown }>('books', { body: { store: source } }),
        new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), COVER_STORE_WAIT_MS))),
      ])
      const path = answer?.data?.cover
      return typeof path === 'string' && POLL_COVER_PATH.test(path) ? path : null
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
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

    /**
     * Posts for `visibility`: a text (`body`), or — with `images`, already uploaded (`uploadImage`) — a photo post whose
     * `body` is the caption (may be empty). Idempotent on `clientId`. Resolves to the new post.
     */
    async create(clientId: string, visibility: FeedVisibility, body: string, images: FeedImage[] = []): Promise<Loaded<FeedPost>> {
      const { data, error } = await client.rpc('create_post', {
        p_client_id: clientId,
        p_kind: images.length > 0 ? 'image' : 'text',
        p_visibility: visibility,
        p_body: body,
        p_images: images.length > 0 ? images.map((i) => ({ path: i.path, width: i.width, height: i.height, kind: i.kind })) : null,
      })
      if (error) return failed(translateFeedError(error.message))
      return post(data as string)
    },

    /**
     * Posts a poll for `visibility`: the question, 2–6 options (words, or a book from the search whose cover our server keeps
     * first), single or multi select and an optional end time. Idempotent on `clientId`. Resolves to the new post.
     */
    async createPoll(clientId: string, visibility: FeedVisibility, draft: PollDraft): Promise<Loaded<FeedPost>> {
      const sources = [...new Set(draft.options.map((o) => o.book?.source ?? null).filter((s): s is string => !!s))]
      const kept: Record<string, string | null> = {}
      await Promise.all(sources.map(async (source) => (kept[source] = await keepCover(source))))
      const { data, error } = await client.rpc('create_post', {
        p_client_id: clientId,
        p_kind: 'poll',
        p_visibility: visibility,
        p_body: null,
        p_images: null,
        p_poll: pollPayload(draft, kept),
      })
      if (error) return failed(translateFeedError(error.message))
      return post(data as string)
    },

    /**
     * Posts a book post for `visibility`: the book from the search (its cover kept by our server first), a status with the
     * fields it takes, and her optional words. Idempotent on `clientId`. Resolves to the new post.
     */
    async createBook(clientId: string, visibility: FeedVisibility, body: string, draft: BookDraft): Promise<Loaded<FeedPost>> {
      const source = draft.book?.source ?? null
      const cover = source ? await keepCover(source) : null
      const { data, error } = await client.rpc('create_post', {
        p_client_id: clientId,
        p_kind: 'book',
        p_visibility: visibility,
        p_body: body,
        p_images: null,
        p_book: bookPayload(draft, cover),
      })
      if (error) return failed(translateFeedError(error.message))
      return post(data as string)
    },

    /** She joins a buddy read (idempotent). Resolves to the book as she now sees it. */
    async joinBook(postId: string): Promise<Loaded<FeedBook>> {
      const { data, error } = await client.rpc('join_book_read', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      const book = toFeedBook(client, data as FeedBookRow | null)
      return book ? loaded(book) : failed(translateFeedError('feed_post_unavailable'))
    },

    /** She takes her join back. Resolves to the book as she now sees it. */
    async leaveBook(postId: string): Promise<Loaded<FeedBook>> {
      const { data, error } = await client.rpc('leave_book_read', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      const book = toFeedBook(client, data as FeedBookRow | null)
      return book ? loaded(book) : failed(translateFeedError('feed_post_unavailable'))
    },

    /** Everyone who joined a buddy read, whom she may see, in the order they joined. */
    async bookJoiners(postId: string): Promise<Loaded<FeedBookJoiner[]>> {
      const { data, error } = await client.rpc('feed_book_joiners', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(toFeedBookJoiners(client, (data ?? []) as FeedBookJoinerRow[]))
    },

    /** The author makes the group of her call (once somebody is dabei). Idempotent: resolves to the conversation. */
    async createBuddyGroup(postId: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('create_buddy_group', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(data as string)
    },

    /** An invited member joins the call's group (idempotent). Resolves to the conversation. */
    async joinBuddyGroup(postId: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('join_buddy_group', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(data as string)
    },

    /** „Nicht jetzt“: the row in Friends and its dot go; the button on the call stays. */
    async dismissBuddyGroupInvite(postId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('dismiss_buddy_group_invite', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(null)
    },

    /** The author closes her call's group to new readers (`open` false) or opens it again (D17). Resolves to the new state. */
    async setBookChat(postId: string, open: boolean): Promise<Loaded<boolean>> {
      const { data, error } = await client.rpc('set_book_chat', { p_post: postId, p_open: open })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(data === true)
    },

    /** What the prompt shows for a call's group she is invited to; null when there is nothing to show (not invited, not in). */
    async buddyGroupPreview(postId: string): Promise<Loaded<BuddyGroupPreview | null>> {
      const { data, error } = await client.rpc('preview_buddy_group', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(toBuddyGroupPreview(client, data as BuddyGroupPreviewRow | null))
    },

    /**
     * Her vote: the options she ticked (one on a single-select poll), final. Resolves to the poll as she now sees it, with
     * the result.
     */
    async vote(postId: string, optionIds: string[]): Promise<Loaded<FeedPoll>> {
      const { data, error } = await client.rpc('vote', { p_post: postId, p_option_ids: optionIds })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      const poll = toFeedPoll(client, data as FeedPollRow | null)
      return poll ? loaded(poll) : failed(translateFeedError('feed_post_unavailable'))
    },

    /** The creator only: every option with the members who chose it. */
    async pollVoters(postId: string): Promise<Loaded<FeedPollVoterGroup[]>> {
      const { data, error } = await client.rpc('feed_poll_voters', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(toFeedPollVoters(client, (data ?? []) as FeedPollVoterRow[]))
    },

    /** The creator ends her poll now. Resolves to the poll as it now stands. */
    async endPoll(postId: string): Promise<Loaded<FeedPoll>> {
      const { data, error } = await client.rpc('end_poll', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      const poll = toFeedPoll(client, data as FeedPollRow | null)
      return poll ? loaded(poll) : failed(translateFeedError('feed_post_unavailable'))
    },

    /**
     * The creator changes her poll's question (before the first vote) and end time (`endsAt` ISO, null = none; once a vote
     * exists only earlier). Resolves to the poll as it now stands.
     */
    async editPoll(postId: string, question: string, endsAt: string | null): Promise<Loaded<FeedPoll>> {
      const { data, error } = await client.rpc('edit_poll', { p_post: postId, p_question: question, p_ends_at: endsAt })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      const poll = toFeedPoll(client, data as FeedPollRow | null)
      return poll ? loaded(poll) : failed(translateFeedError('feed_post_unavailable'))
    },

    /**
     * Uploads a prepared photo (`preparePhoto`: JPEG or a gallery GIF, ≤ 2 MB) into her folder of `feed-media`;
     * resolves to its path. The name is a fresh one, so a retry after a failure never meets its own half-written file.
     */
    async uploadImage(photo: Blob): Promise<Loaded<string>> {
      const { data } = await client.auth.getSession()
      const me = data.session?.user.id
      if (!me) return failed(translateFeedError('not_signed_in'))
      const type = photo.type === 'image/gif' || photo.type === 'image/webp' ? photo.type : 'image/jpeg'
      const ext = type === 'image/gif' ? 'gif' : type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${me}/${globalThis.crypto.randomUUID()}.${ext}`
      const { error } = await client.storage
        .from(FEED_MEDIA_BUCKET)
        .upload(path, photo, { contentType: type, upsert: false, cacheControl: '3600' })
      if (error) return failed(/fetch|network|load failed|offline/i.test(error.message) ? translateFeedError(error.message) : FEED_ERRORS.feed_image_upload_failed)
      return loaded(path)
    },

    /**
     * Short-lived URLs for the photos of posts she may read (the bucket is private; the policy asks the post's own
     * rule per object). A path she may not read is left out.
     */
    async mediaUrls(paths: string[]): Promise<Loaded<Record<string, string>>> {
      if (paths.length === 0) return loaded({})
      const { data, error } = await client.storage.from(FEED_MEDIA_BUCKET).createSignedUrls(paths, FEED_MEDIA_URL_SECONDS)
      if (error) return failed(translateFeedError(error.message))
      const urls: Record<string, string> = {}
      for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl
      return loaded(urls)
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
            avatarUrl: r.avatar_path ? avatarPublicUrl(client, r.avatar_path) : null,
            emoji: r.emoji as ReactionEmoji,
            createdAt: r.created_at,
          })),
      )
    },

    /** Reports a post she may read to the Orga (the chat's reasons and limit). She cannot read it back. */
    async report(postId: string, { reason, note = null }: Report): Promise<Done> {
      const { error } = await client.rpc('report_feed_item', { p_post: postId, p_comment: null, p_reason: reason, p_note: note })
      if (error) return refusedWith(translateFeedError(error.code === '22P02' ? 'report_post_unavailable' : error.message))
      return done()
    },

    /** Reports a comment she may read (the same reasons and limit). */
    async reportComment(commentId: string, { reason, note = null }: Report): Promise<Done> {
      const { error } = await client.rpc('report_feed_item', { p_post: null, p_comment: commentId, p_reason: reason, p_note: note })
      if (error) return refusedWith(translateFeedError(error.code === '22P02' ? 'report_comment_unavailable' : error.message))
      return done()
    },

    // ------------------------------------------------------------------ comments

    /** The comments under a post she may read: top-level ones oldest first, each with its replies (at most 500 top-level). */
    async comments(postId: string): Promise<Loaded<FeedComment[]>> {
      const { data, error } = await client.rpc('feed_comments', { p_post: postId })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(((data ?? []) as FeedCommentRow[]).map((row) => toFeedComment(client, row)))
    },

    /**
     * Comments on a post (any kind), or replies under the top-level comment `parentId`; `replyToId` names the reply a
     * reply answers; `gif` is a GIF from KLIPY (alone: `body` empty). Idempotent on `clientId`. Resolves to the new comment's id.
     */
    async comment(
      postId: string,
      clientId: string,
      body: string,
      reply: { parentId: string; replyToId: string | null } | null = null,
      gif: FeedGif | null = null,
    ): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('add_comment', {
        p_post: postId,
        p_parent: reply?.parentId ?? null,
        p_body: body,
        p_client_id: clientId,
        p_reply_to: reply?.replyToId ?? null,
        p_media_url: gif?.url ?? null,
        p_media_width: gif ? Math.round(gif.width) : null,
        p_media_height: gif ? Math.round(gif.height) : null,
      })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_post_unavailable' : error.message))
      return loaded(data as string)
    },

    /** Changes the text of her comment. Resolves to when it was edited, null when the text was the same. */
    async editComment(id: string, body: string): Promise<Loaded<string | null>> {
      const { data, error } = await client.rpc('edit_comment', { p_id: id, p_body: body })
      if (error) return failed(translateFeedError(error.code === '22P02' ? 'feed_comment_unavailable' : error.message))
      return loaded((data as string | null) ?? null)
    },

    /** Deletes her comment, or any under her own post: with replies it stays as „Kommentar gelöscht“. */
    removeComment(id: string): Promise<Done> {
      return act('delete_comment', { p_id: id })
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
    /** Hides a comment: only its author still reads it. Logged. */
    hideComment(id: string, reason: string | null = null): Promise<Done> {
      return act('admin_hide_comment', { p_id: id, p_reason: reason })
    },
    unhideComment(id: string): Promise<Done> {
      return act('admin_unhide_comment', { p_id: id })
    },
    /** Deletes any comment (with replies it reads „Kommentar gelöscht“). Logged. */
    adminDeleteComment(id: string): Promise<Done> {
      return act('admin_delete_comment', { p_id: id })
    },
  }
}

export type Feed = ReturnType<typeof createFeed>
