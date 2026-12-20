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
 * The rows a search leaves: a folded substring of her name or of the last
 * message's preview. A blank query returns every row in the order it came in
 * (a fresh array). Hidden rows are not treated differently — the caller decides
 * which rows it passes in.
 */
export function filterChats<T extends ChatFilterRow>(rows: readonly T[], query: string): T[] {
  const needle = foldText(query)
  if (!needle) return [...rows]
  return rows.filter(
    (row) => foldText(row.name).includes(needle) || foldText(row.lastMessage?.preview ?? '').includes(needle),
  )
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
