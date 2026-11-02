import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarPublicUrl, coverPublicUrl } from './profile'
import {
  BOOK_BLURB_MAX,
  BOOK_PAGE_MAX,
  BOOK_QUOTE_MAX,
  BOOK_START_MAX_DAYS,
  BOOK_STARS_MAX,
  BOOK_STATUSES,
  BOOK_VERDICT_MAX,
  isBookStatus,
  type BookMoment,
  type BookStatus,
} from './bookMoment'

export * from './bookMoment'

/**
 * The Feed's book posts (r10-feed-book): one book from the search with a status — „Lese gerade“ (`reading`, with the
 * page), „Gerade beendet“ (`finished`, stars and one line), „Lese ich als Nächstes“ (`next`), „Wer liest mit?“ (`buddy`,
 * the day it starts, members join) or a passage (`quote`, with its page) — as the database sends it (`feed_book`), the
 * pure rules around it (the draft in the composer and its checks, the payload `create_post` takes, the bar, the shelf
 * hint) and the join of a buddy read. Framework-free like `data/feed.ts`, which re-exports it. Every rule is the
 * database's; this file words nothing (the sentences are `copy/feedBook.ts` and `FEED_ERRORS`).
 */


// -------------------------------------------------------------------- limits

// The statuses, limits, the draft and its checks are `data/bookMoment.ts` (the chat's book card shares them); the Feed's
// names stay as they were.
export const FEED_BOOK_STATUSES = BOOK_STATUSES
export type FeedBookStatus = BookStatus
export const isFeedBookStatus = isBookStatus
export const FEED_BOOK_VERDICT_MAX = BOOK_VERDICT_MAX
export const FEED_BOOK_QUOTE_MAX = BOOK_QUOTE_MAX
export const FEED_BOOK_PAGE_MAX = BOOK_PAGE_MAX
export const FEED_BOOK_BLURB_MAX = BOOK_BLURB_MAX
export const FEED_BOOK_START_MAX_DAYS = BOOK_START_MAX_DAYS
export const FEED_BOOK_STARS_MAX = BOOK_STARS_MAX

// --------------------------------------------------------------------- types

/** Someone who joined a buddy read. */
export type FeedBookJoiner = {
  memberId: string
  name: string
  avatarUrl: string | null
  joinedAt?: string
  /** The call's author only: this joiner is in the group chat. Undefined for everybody else (nothing marks the others). */
  inChat?: boolean
}

/** A book post as one member sees it. `cover` is our copy's public URL. */
export type FeedBook = BookMoment & {
  blurb: string | null
  /** `YYYY-MM-DD`, a buddy read only. */
  startsOn: string | null
  /** She joined (a buddy read). */
  joined: boolean
  /** How many she may see joined. */
  joinCount: number
  /** The first three, for the faces. */
  joiners: FeedBookJoiner[]
  /** The call's group chat (docs/plans/groups.md, D24): the conversation when one exists, whether she is in it, invited to it, and whether it takes new readers. */
  groupId: string | null
  inGroup: boolean
  invited: boolean
  groupOpen: boolean
}
export type FeedBookJoinerRow = {
  id: string
  name: string | null
  avatar_path: string | null
  updated_at: string | null
  joined_at?: string
  in_chat?: boolean
}

export type FeedBookRow = {
  status: string
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  blurb: string | null
  progress_page: number | null
  page_count: number | null
  rating: number | null
  verdict: string | null
  starts_on: string | null
  quote: string | null
  quote_page: number | null
  joined: boolean
  join_count: number
  joiners: FeedBookJoinerRow[] | null
  group_id?: string | null
  in_group?: boolean
  invited?: boolean
  group_open?: boolean
}

// ------------------------------------------------------------------- mapping

export function toFeedBookJoiners(client: SupabaseClient, rows: FeedBookJoinerRow[] | null | undefined): FeedBookJoiner[] {
  return (rows ?? []).map((r) => ({
    memberId: r.id,
    name: r.name ?? '',
    avatarUrl: r.avatar_path && r.updated_at ? avatarPublicUrl(client, r.avatar_path, r.updated_at) : null,
    ...(r.joined_at ? { joinedAt: r.joined_at } : {}),
    ...(typeof r.in_chat === 'boolean' ? { inChat: r.in_chat } : {}),
  }))
}

/** The book of a post row (`feed_post`'s `book`) as the app's; null for another kind of post. */
export function toFeedBook(client: SupabaseClient, row: FeedBookRow | null | undefined): FeedBook | null {
  if (!row || !isFeedBookStatus(row.status)) return null
  return {
    status: row.status,
    title: row.title,
    author: row.author,
    cover: row.cover ? coverPublicUrl(client, row.cover) : null,
    isbn: row.isbn,
    blurb: row.blurb,
    progressPage: row.progress_page,
    pageCount: row.page_count,
    rating: row.rating,
    verdict: row.verdict,
    startsOn: row.starts_on,
    quote: row.quote,
    quotePage: row.quote_page,
    joined: row.joined === true,
    joinCount: row.join_count ?? 0,
    joiners: toFeedBookJoiners(client, row.joiners),
    groupId: row.group_id ?? null,
    inGroup: row.in_group === true,
    invited: row.invited === true,
    groupOpen: row.group_open === true,
  }
}

/**
 * Her row in the call's group, as `inviteState` (components/feed/inviteState.ts) takes it, from the four answers of `feed_book`:
 * in it; invited (left it herself, or never came in); out although the group takes new readers and she joined the read (an
 * admin removed her: the one case that is neither); none otherwise.
 */
export function chatMembership(book: Pick<FeedBook, 'groupId' | 'inGroup' | 'invited' | 'groupOpen' | 'joined'>): 'active' | 'left' | 'removed' | null {
  if (book.groupId === null) return null
  if (book.inGroup) return 'active'
  if (book.invited) return 'left'
  return book.joined && book.groupOpen ? 'removed' : null
}

/** What the prompt shows (`preview_buddy_group`): the group of a call she is invited to, who opened it and who is in. */
export type BuddyGroupPreview = {
  conversationId: string
  title: string
  bookCover: string | null
  openedBy: { memberId: string; name: string; avatarUrl: string | null }
  /** The others she may see in it, the opener not counted. */
  memberCount: number
  /** The first three of them. */
  faces: FeedBookJoiner[]
}

export type BuddyGroupPreviewRow = {
  conversation_id: string
  title: string
  book: { title?: string; author?: string; cover?: string | null } | null
  opened_by: { id: string; name: string | null; avatar_path: string | null; updated_at: string | null }
  member_count: number
  faces: FeedBookJoinerRow[] | null
}

export function toBuddyGroupPreview(client: SupabaseClient, row: BuddyGroupPreviewRow | null | undefined): BuddyGroupPreview | null {
  if (!row) return null
  const [opener] = toFeedBookJoiners(client, [row.opened_by])
  return {
    conversationId: row.conversation_id,
    title: row.title,
    bookCover: row.book?.cover ? coverPublicUrl(client, row.book.cover) : null,
    openedBy: { memberId: opener!.memberId, name: opener!.name, avatarUrl: opener!.avatarUrl },
    memberCount: row.member_count ?? 0,
    faces: toFeedBookJoiners(client, row.faces),
  }
}

/** The book as the profile's book sheet takes it (`BookSheet`): title, author, our cover, ISBN and Klappentext. */
export const bookOfPost = (book: FeedBook) => ({
  title: book.title,
  author: book.author,
  cover: book.cover,
  isbn: book.isbn,
  blurb: book.blurb,
})

// ------------------------------------------------------------------ the reads

/** The first names for the line under the faces, at most two, then how many more: „Lena, Sofia und 3 weitere sind dabei“. */
export function joinerNames(book: Pick<FeedBook, 'joiners' | 'joinCount'>, meId: string | null, me: string): { names: string[]; more: number } {
  const names = book.joiners.slice(0, 2).map((j) => (j.memberId === meId ? me : (j.name.trim().split(/\s+/)[0] ?? '')))
  return { names, more: Math.max(0, book.joinCount - names.length) }
}

/** Whom the author's „Gruppenchat erstellen“ invites, for its sentence: all of them up to three, then two names and the rest. */
export function inviteeNames(book: Pick<FeedBook, 'joiners' | 'joinCount'>): { names: string[]; more: number } {
  const all = book.joiners.map((j) => j.name.trim().split(/\s+/)[0] ?? '')
  if (book.joinCount <= all.length) return { names: all, more: 0 }
  return { names: all.slice(0, 2), more: book.joinCount - 2 }
}

// ----------------------------------------------------------------- the shelf

/** The title as the shelves compare it: case, accents, ß, punctuation and spacing folded. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

type ShelfBook = { title: string; author: string | null }
export type Shelves = { sub: readonly ShelfBook[]; top: readonly ShelfBook[] }

/**
 * Whether a book of a post is on the viewer's own shelf, for the quiet hint under it: her SuB first („Steht auch auf
 * deinem SuB“), then her Lieblingsbücher; never „Nicht meins“. The same title, and the same author when both name one.
 * Local to her phone: nothing about her shelf goes anywhere.
 */
export function shelfHint(book: ShelfBook, shelves: Shelves): 'sub' | 'top' | null {
  const title = fold(book.title)
  if (!title) return null
  const author = book.author ? fold(book.author) : ''
  const same = (b: ShelfBook) => {
    if (fold(b.title) !== title) return false
    const other = b.author ? fold(b.author) : ''
    return !author || !other || author === other || author.split(' ').sort().join(' ') === other.split(' ').sort().join(' ')
  }
  if (shelves.sub.some(same)) return 'sub'
  if (shelves.top.some(same)) return 'top'
  return null
}

