import Fuse from 'fuse.js'
import { byLatestMessage, type ChatOrder } from './inbox'

/**
 * The Friends chat list's pure rules (search, pin order, selection): no Nuxt
 * runtime, no Supabase, so the unit project can test them in plain Node.
 * Later tasks build the section list and its actions on these.
 */

/** What search looks at: her name, and the last message's preview when there is one. */
export type ChatFilterRow = { name: string; lastMessage?: { preview: string } | null }

/** A row the pin order sees: whether it is pinned, and what `byLatestMessage` orders by. */
export type ChatSelectionRow = { pinned: boolean } & ChatOrder

/**
 * The form a search compares in: lowercase, diacritics stripped with NFD, runs
 * of whitespace collapsed to one space, ends trimmed. So `Müller` matches
 * `muller`, and a pasted query with a stray double space still finds the chat.
 */
export function foldText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Relevance tiers for a folded query, lowest first: exact name, name prefix,
 * word-start in the name, name substring, fuzzy name, preview substring, fuzzy
 * preview. Within a tier the list's own order (pinned/activity) breaks ties;
 * fuzzy matches with a better Fuse score come first.
 */
const EXACT_NAME = 0
const PREFIX_NAME = 1
const WORD_START_NAME = 2
const SUBSTRING_NAME = 3
const FUZZY_NAME = 4
const PREVIEW = 5
const FUZZY_PREVIEW = 6

/** Fuse only runs for real queries: a single character stays a folded substring, as before. */
const FUZZY_MIN_LENGTH = 2
const FUZZY_THRESHOLD = 0.35

type FuseEntry = { index: number; name: string; preview: string }

function nameTier(name: string, needle: string): number | null {
  if (name === needle) return EXACT_NAME
  if (name.startsWith(needle)) return PREFIX_NAME
  if (name.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(needle))) return WORD_START_NAME
  if (name.includes(needle)) return SUBSTRING_NAME
  return null
}

/**
 * The rows a search finds, ranked by relevance: an exact name match first,
 * then a name prefix or word start, a name substring, a fuzzy name match, and
 * only then the last message's preview. Every comparison runs on `foldText`,
 * so `Ing` finds `Inga` (prefix) above `Döring` (substring) and `doring`
 * matches `Döring`; Fuse adds typo tolerance (`mullr` → `Müller`) without
 * matching unrelated short queries. A blank query returns every row in the
 * order it came in (a fresh array). Hidden rows are not treated differently —
 * the caller decides which rows it passes in.
 */
export function filterChats<T extends ChatFilterRow>(rows: readonly T[], query: string): T[] {
  const needle = foldText(query)
  if (!needle) return [...rows]

  const entries: FuseEntry[] = rows.map((row, index) => ({
    index,
    name: foldText(row.name),
    preview: foldText(row.lastMessage?.preview ?? ''),
  }))

  const fuzzy = new Map<number, { score: number; name: boolean }>()
  if (needle.length >= FUZZY_MIN_LENGTH) {
    const fuse = new Fuse(entries, {
      keys: [
        { name: 'name', weight: 2 },
        { name: 'preview', weight: 1 },
      ],
      includeScore: true,
      includeMatches: true,
      shouldSort: true,
      ignoreLocation: true,
      threshold: FUZZY_THRESHOLD,
      minMatchCharLength: 2,
    })
    for (const hit of fuse.search(needle)) {
      const keys = new Set((hit.matches ?? []).map((match) => match.key))
      fuzzy.set(hit.item.index, { score: hit.score ?? 0, name: keys.has('name') })
    }
  }

  const ranked: { row: T; index: number; tier: number; score: number }[] = []
  for (const entry of entries) {
    const row = rows[entry.index]!
    const directName = nameTier(entry.name, needle)
    if (directName !== null) {
      ranked.push({ row, index: entry.index, tier: directName, score: 0 })
      continue
    }
    const hit = fuzzy.get(entry.index)
    if (hit?.name) {
      ranked.push({ row, index: entry.index, tier: FUZZY_NAME, score: hit.score })
    } else if (entry.preview.includes(needle)) {
      ranked.push({ row, index: entry.index, tier: PREVIEW, score: 0 })
    } else if (hit) {
      ranked.push({ row, index: entry.index, tier: FUZZY_PREVIEW, score: hit.score })
    }
  }

  ranked.sort((a, b) => a.tier - b.tier || a.score - b.score || a.index - b.index)
  return ranked.map((entry) => entry.row)
}

/**
 * The list's order once pins exist: pinned chats above all others, each group
 * ordered by `byLatestMessage` (newest first, no message below, ties kept stable).
 * `inbox.ts` imports cleanly in the unit project (`tests/inbox-sort.test.ts` owns
 * that rule), so this delegates instead of repeating the comparator.
 */
export function byPinnedLatest<T extends ChatSelectionRow>(a: T, b: T): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  return byLatestMessage(a, b)
}

/** Adds an id that is not selected, drops one that is; the selection keeps its order. */
export function toggleSelection(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((entry) => entry !== id) : [...selected, id]
}

/** The selection without any of the given ids, keeping the order of the rest. */
export function removeFromSelection(selected: readonly string[], ids: readonly string[]): string[] {
  const gone = new Set(ids)
  return selected.filter((entry) => !gone.has(entry))
}

/**
 * What the list's pin action does to the selection: all selected chats already
 * pinned → `'unpin'`; anything mixed or unpinned → `'pin'`. Nothing selected
 * offers `'pin'` (the action is disabled then, but the label stays defined).
 */
export function pinAction(selectedIds: readonly string[], pinnedById: Readonly<Record<string, boolean>>): 'pin' | 'unpin' {
  if (selectedIds.length === 0) return 'pin'
  return selectedIds.every((id) => pinnedById[id] === true) ? 'unpin' : 'pin'
}
