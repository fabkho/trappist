import type { GroupInfo, GroupMember } from './groups'

/**
 * The rules the client applies before it asks the database (docs/plans/groups.md, D3–D5, D13; the database decides again):
 * who can be picked, and which entries a member's row offers an admin. Framework-free, so Vitest drives it in plain Node.
 */

/** A group has at least two others besides her (D13) and at most 30 members with her (D4); a public group may grow to 200. */
export const GROUP_MIN_PICKED = 2
export const GROUP_MAX_MEMBERS = 30
export const GROUP_PUBLIC_MAX_MEMBERS = 200
export const GROUP_TITLE_MAX = 60

export type GroupVisibility = 'private' | 'public'

/** A group's member cap: 30 for a group made by hand (D4), 200 for a public one. */
export const groupCap = (visibility: GroupVisibility = 'private'): number =>
  visibility === 'public' ? GROUP_PUBLIC_MAX_MEMBERS : GROUP_MAX_MEMBERS

/** A person the picker offers: someone she may add to a group. */
export type Pickable = { id: string; name: string; avatarUrl: string | null }

/** How many suggestions the creation sheets' picker offers under an empty search. */
export const PICKER_SUGGESTION_COUNT = 3

/**
 * What the recent-connection suggestion rule needs of an inbox row: direct rows she has not hidden, whose partner has
 * not departed, and no optimistic pending row.
 */
export type SuggestionConversation = {
  kind: 'direct' | 'group'
  memberId?: string | null
  name: string
  lastMessage: { at: string } | null
  hidden?: boolean
  departed?: boolean
  pending?: boolean
}

function suggestionTime(row: SuggestionConversation): number | null {
  if (!row.lastMessage) return null
  const at = Date.parse(row.lastMessage.at)
  return Number.isNaN(at) ? null : at
}

/** The inbox's own order (newest first, chats without a message below, ties by name), kept local to avoid a cycle. */
function byLatestSuggestion(a: SuggestionConversation, b: SuggestionConversation): number {
  const at = suggestionTime(a)
  const bt = suggestionTime(b)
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

/**
 * Her recent 1:1 connections in the order the suggestions use them: direct inbox rows only, without hidden, departed
 * or pending rows, most recent first, each member once.
 */
export function recentConnectionIds(rows: readonly SuggestionConversation[]): string[] {
  const direct = rows.filter(
    (row) => row.kind === 'direct' && !!row.memberId && !row.hidden && !row.departed && !row.pending,
  )
  direct.sort(byLatestSuggestion)
  const seen = new Set<string>()
  const ids: string[] = []
  for (const row of direct) {
    const id = row.memberId!
    if (seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

/**
 * The picker's suggestions under an empty search: up to three, recent connections first (in the order given), then
 * filled from the remaining addable options by name so there are three when available. Picked people are left out.
 */
export function suggestionOptions(
  suggestionIds: readonly string[],
  options: readonly Pickable[],
  picked: readonly string[] = [],
  limit = PICKER_SUGGESTION_COUNT,
): Pickable[] {
  const byId = new Map(options.map((option) => [option.id, option]))
  const taken = new Set(picked)
  const out: Pickable[] = []
  const take = (option: Pickable | undefined) => {
    if (!option || taken.has(option.id) || out.length >= limit) return
    taken.add(option.id)
    out.push(option)
  }
  for (const id of suggestionIds) take(byId.get(id))
  if (out.length < limit) {
    for (const option of [...options].sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
      if (out.length >= limit) break
      take(option)
    }
  }
  return out
}

/** A row of `addable_members()`: everyone she may add (complete, visible both ways, not hidden or banned, not herself). */
export type AddableMemberRow = { id: string; name: string; avatar_path: string | null; updated_at: string }

/** A row of `addable_members()` as the picker lists it; `avatar` turns a picture's path into a URL. */
export const toPickable = (row: AddableMemberRow, avatar: (path: string) => string): Pickable => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar_path ? avatar(row.avatar_path) : null,
})

/**
 * Who the picker offers: the rows `addable_members()` returned (the database decides who she may see and add), without
 * `exclude` (the members already in the group) and nobody twice, by name so the list is the same each time she opens it.
 */
export function pickableMembers(rows: readonly Pickable[], exclude: ReadonlySet<string> = new Set()): Pickable[] {
  const seen = new Set<string>()
  const out: Pickable[] = []
  for (const row of rows) {
    if (exclude.has(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    out.push(row)
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

/** How many more a group can take: its cap minus the members it has (D4: 30 for a private group). */
export const roomLeft = (memberCount: number, visibility: GroupVisibility = 'private'): number =>
  Math.max(0, groupCap(visibility) - memberCount)

/** The name as the database will have it: trimmed, 1–60. */
export const titleValid = (title: string): boolean => {
  const n = [...title.trim()].length
  return n >= 1 && n <= GROUP_TITLE_MAX
}

/** What a member's row offers the admin looking at it. Nothing for a member (no admin entries), nothing on her own row but stepping down. */
export type MemberActions = { makeAdmin: boolean; removeAdmin: boolean; remove: boolean }

const NONE: MemberActions = { makeAdmin: false, removeAdmin: false, remove: false }

/**
 * D5: several admins are normal and any admin may be taken back, also another's and her own, but the last one stays:
 * „Als Admin entfernen“ is never offered while the target is the only admin (on herself too). On her own row there is no
 * „Aus der Gruppe entfernen“ (that is „Gruppe verlassen“). Members see none of it (`canManage` false).
 */
export function memberActions(info: Pick<GroupInfo, 'canManage' | 'members'>, member: GroupMember, me: string | null): MemberActions {
  if (!info.canManage) return NONE
  const admins = info.members.filter((m) => m.role === 'admin').length
  const self = member.id === me
  const isAdmin = member.role === 'admin'
  return {
    makeAdmin: !isAdmin,
    removeAdmin: isAdmin && admins > 1,
    remove: !self,
  }
}

/** True when a row has any entry: the ⋯ is drawn only then. */
export const hasActions = (actions: MemberActions): boolean => actions.makeAdmin || actions.removeAdmin || actions.remove
