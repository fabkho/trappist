import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarPublicUrl, coverPublicUrl } from './profile'

/**
 * The polls of the Feed (docs/plans/feed.md, wave F4): the poll as the database sends it (`feed_poll`), the pure
 * rules around it (the percent, the leaders, the draft in the composer and its checks) and the payload `create_post`
 * takes. Framework-free like `data/feed.ts`, which re-exports it. Every rule is the database's: who sees the counts
 * (only after she voted, as the creator, or once the poll is closed), who sees who voted (the creator), that a vote is
 * final, and what the first vote locks. This file words nothing; the sentences are `copy/feed.ts` and `FEED_ERRORS`.
 */

// -------------------------------------------------------------------- limits

export const FEED_POLL_QUESTION_MAX = 300
/** The longest free-text option; a book option's title may be longer (200). */
export const FEED_POLL_OPTION_MAX = 120
export const FEED_POLL_OPTIONS_MIN = 2
export const FEED_POLL_OPTIONS_MAX = 6
/** An end time lies at least this far from now … */
export const FEED_POLL_END_MIN_MS = 5 * 60_000
/** … and at most this many days. The database decides. */
export const FEED_POLL_END_MAX_DAYS = 30

// --------------------------------------------------------------------- types

/** A book as an option: from the book search, with our copy of the cover (public URL) when the search had one. */
export type FeedPollBook = { title: string; author: string | null; cover: string | null }

/** One option. `count` is null while the result is hidden from her. */
export type FeedPollOption = {
  id: string
  position: number
  /** Free text; null for a book. */
  label: string | null
  book: FeedPollBook | null
  count: number | null
}

/** A poll as one member sees it. */
export type FeedPoll = {
  question: string
  /** More than one option may be chosen (all in one vote). */
  multi: boolean
  /** When it ends by itself; null = until the creator ends it. */
  endsAt: string | null
  /** Ended: by its creator, or its end time has come. */
  closed: boolean
  /** She voted (final). */
  voted: boolean
  /** The ids she chose. */
  myOptions: string[]
  /** The counts are there: she voted, she is the creator, or the poll is closed. */
  results: boolean
  /** How many members voted; null while the result is hidden. */
  voters: number | null
  /** The creator only: a vote exists, so the question and options are locked. Null for everybody else. */
  locked: boolean | null
  options: FeedPollOption[]
}

export type FeedPollOptionRow = {
  id: string
  position: number
  label: string | null
  book: { title: string; author: string | null; cover: string | null } | null
  count: number | null
}

export type FeedPollRow = {
  question: string
  multi: boolean
  ends_at: string | null
  closed: boolean
  voted: boolean
  my_options: string[] | null
  results: boolean
  voters: number | null
  locked: boolean | null
  options: FeedPollOptionRow[] | null
}

/** One voter, for the creator's sheet. */
export type FeedPollVoter = { memberId: string; name: string; avatarUrl: string | null; votedAt: string }

/** What the creator's sheet lists: every option with those who chose it. */
export type FeedPollVoterGroup = { optionId: string; voters: FeedPollVoter[] }

export type FeedPollVoterRow = {
  option_id: string
  voters: Array<{ id: string; name: string | null; avatar_path: string | null; updated_at: string | null; voted_at: string }>
}

// ------------------------------------------------------------------- mapping

/** The poll of a post row (`feed_post`'s `poll`) as the app's; null for another kind of post. */
export function toFeedPoll(client: SupabaseClient, row: FeedPollRow | null | undefined): FeedPoll | null {
  if (!row) return null
  return {
    question: row.question,
    multi: row.multi,
    endsAt: row.ends_at,
    closed: row.closed,
    voted: row.voted,
    myOptions: row.my_options ?? [],
    results: row.results,
    voters: row.voters,
    locked: row.locked,
    options: [...(row.options ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((o) => ({
        id: o.id,
        position: o.position,
        label: o.label,
        book: o.book ? { title: o.book.title, author: o.book.author, cover: o.book.cover ? coverPublicUrl(client, o.book.cover) : null } : null,
        count: o.count,
      })),
  }
}

/** What an option says: the free text, or the book's title. */
export const optionText = (option: Pick<FeedPollOption, 'label' | 'book'>): string => option.label ?? option.book?.title ?? ''

// ----------------------------------------------------------------- the result

/** An option's share of the voters, in whole percent (a multi-select poll adds up to more than 100). 0 with no voters. */
export function pollPercent(count: number | null, voters: number | null): number {
  if (!count || !voters || voters <= 0) return 0
  return Math.min(100, Math.round((count / voters) * 100))
}

/** The ids of the options in front (the most votes, at least one): a closed poll lights them. */
export function pollLeaders(poll: Pick<FeedPoll, 'options'>): string[] {
  const top = Math.max(0, ...poll.options.map((o) => o.count ?? 0))
  return top > 0 ? poll.options.filter((o) => (o.count ?? 0) === top).map((o) => o.id) : []
}

/** The poll after her vote, before the database's answer replaces it: hers marked, her voice counted. Pure. */
export function withVote(poll: FeedPoll, optionIds: readonly string[]): FeedPoll {
  if (poll.voted) return poll
  const chosen = new Set(optionIds)
  return {
    ...poll,
    voted: true,
    myOptions: poll.options.filter((o) => chosen.has(o.id)).map((o) => o.id),
    results: true,
    voters: (poll.voters ?? 0) + 1,
    options: poll.options.map((o) => ({ ...o, count: (o.count ?? 0) + (chosen.has(o.id) ? 1 : 0) })),
  }
}

/** The ids she may tick next: one at a time on a single-select poll (a tick replaces the last), any on a multi-select one. */
export function toggleChoice(poll: Pick<FeedPoll, 'multi'>, chosen: readonly string[], id: string): string[] {
  if (!poll.multi) return chosen.length === 1 && chosen[0] === id ? [] : [id]
  return chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]
}

/** The poll with her question and end time changed (her edit, before the database's answer). Pure. */
export const withPollEdit = (poll: FeedPoll, question: string, endsAt: string | null): FeedPoll => ({ ...poll, question, endsAt })

// ----------------------------------------------------------------- the draft

/** One option in the composer: typed words, or a book picked from the search (with the cover's source until it is kept). */
export type PollDraftOption = {
  key: string
  label: string
  book: { title: string; author: string; source: string | null } | null
}

/** The poll she is writing. `day` is `YYYY-MM-DD` and `time` `HH:MM`, her local time; used when `endsOn`. */
export type PollDraft = {
  question: string
  multi: boolean
  options: PollDraftOption[]
  endsOn: boolean
  day: string
  time: string
}

let draftKeys = 0
export const blankPollOption = (): PollDraftOption => ({ key: `o${++draftKeys}`, label: '', book: null })

/** A fresh draft: two empty options, single select, no end. */
export const newPollDraft = (): PollDraft => ({ question: '', multi: false, options: [blankPollOption(), blankPollOption()], endsOn: false, day: '', time: '' })

/** What the option says (the typed words, or the book's title), trimmed. */
export const draftOptionText = (o: PollDraftOption): string => (o.book ? o.book.title : o.label).trim()

const pad = (n: number) => String(n).padStart(2, '0')
/** The local day as `YYYY-MM-DD`. */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Her end time as a moment: the local day and time; null when either is missing or unreadable. */
export function endsAtOf(day: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  const t = /^(\d{2}):(\d{2})$/.exec(time)
  if (!d || !t) return null
  const at = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]))
  return Number.isNaN(at.getTime()) ? null : at
}

/** The local day and time of a moment (`YYYY-MM-DD`, `HH:MM`). */
export function endParts(iso: string): { day: string; time: string } {
  const at = new Date(iso)
  return { day: dayOf(at), time: `${pad(at.getHours())}:${pad(at.getMinutes())}` }
}

/** The draft of an existing poll, for changing its question and end time. The options are shown as they stand. */
export function draftOfPoll(poll: FeedPoll): PollDraft {
  const end = poll.endsAt ? endParts(poll.endsAt) : { day: '', time: '' }
  return {
    question: poll.question,
    multi: poll.multi,
    options: poll.options.map((o) => ({
      key: o.id,
      label: o.label ?? '',
      book: o.book ? { title: o.book.title, author: o.book.author ?? '', source: null } : null,
    })),
    endsOn: poll.endsAt !== null,
    day: end.day,
    time: end.time,
  }
}

/** What she gets when she turns „Endet“ on: tomorrow, 18:00. */
export function defaultEnd(now: Date = new Date()): { day: string; time: string } {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return { day: dayOf(tomorrow), time: '18:00' }
}

/** Which part of the draft is wrong, or null. The database decides again; this keeps the obvious from a round trip. */
export type PollDraftProblem = 'question' | 'options' | 'duplicate' | 'end'

export function pollDraftProblem(draft: PollDraft, now: Date = new Date(), editing = false): PollDraftProblem | null {
  const question = draft.question.trim()
  if (question.length < 1 || question.length > FEED_POLL_QUESTION_MAX) return 'question'
  // Changing a poll touches the question and the end time only: the options are as they were posted.
  if (editing) {
    if (!draft.endsOn) return null
    const at = endsAtOf(draft.day, draft.time)
    return at && at.getTime() > now.getTime() ? null : 'end'
  }
  const texts = draft.options.map(draftOptionText).filter((t) => t !== '')
  if (texts.length < FEED_POLL_OPTIONS_MIN || texts.length > FEED_POLL_OPTIONS_MAX) return 'options'
  if (draft.options.some((o) => !o.book && o.label.trim().length > FEED_POLL_OPTION_MAX)) return 'options'
  const keys = draft.options.filter((o) => draftOptionText(o) !== '').map((o) => `${draftOptionText(o).toLowerCase()}|${o.book?.author.trim().toLowerCase() ?? ''}`)
  if (new Set(keys).size !== keys.length) return 'duplicate'
  if (draft.endsOn) {
    const at = endsAtOf(draft.day, draft.time)
    if (!at) return 'end'
    const ahead = at.getTime() - now.getTime()
    if (ahead < FEED_POLL_END_MIN_MS || ahead > FEED_POLL_END_MAX_DAYS * 24 * 3600_000) return 'end'
  }
  return null
}

/** The payload of `create_post`'s `p_poll`: empty options left out, each book with the path our server kept for its cover (`covers`, by source). */
export function pollPayload(draft: PollDraft, covers: Readonly<Record<string, string | null>> = {}) {
  const at = draft.endsOn ? endsAtOf(draft.day, draft.time) : null
  return {
    question: draft.question.trim(),
    multi: draft.multi,
    ends_at: at ? at.toISOString() : null,
    options: draft.options
      .filter((o) => draftOptionText(o) !== '')
      .map((o) =>
        o.book
          ? { title: o.book.title.trim(), author: o.book.author.trim() || null, cover: (o.book.source && covers[o.book.source]) || null }
          : { label: o.label.trim() },
      ),
  }
}

/** The path of a book cover in `covers` (`feed_poll_options_cover`). */
export const POLL_COVER_PATH = /^books\/[0-9a-f]{32}\.(jpg|png|webp)$/

/** The voters of a poll as the sheet lists them. */
export function toFeedPollVoters(client: SupabaseClient, rows: FeedPollVoterRow[]): FeedPollVoterGroup[] {
  return rows.map((g) => ({
    optionId: g.option_id,
    voters: g.voters.map((v) => ({
      memberId: v.id,
      name: v.name ?? '',
      avatarUrl: v.avatar_path && v.updated_at ? avatarPublicUrl(client, v.avatar_path, v.updated_at) : null,
      votedAt: v.voted_at,
    })),
  }))
}
