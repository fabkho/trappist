import type { InboxConversation } from './inbox'
import type { GroupInfo, GroupMember } from './groups'

/**
 * The rules the client applies before it asks the database (docs/plans/groups.md, D3–D5, D13; the database decides again):
 * who can be picked, and which entries a member's row offers an admin. Framework-free, so Vitest drives it in plain Node.
 */

/** A group has at least two others besides her (D13) and at most 30 members with her (D4). */
export const GROUP_MIN_PICKED = 2
export const GROUP_MAX_MEMBERS = 30
export const GROUP_TITLE_MAX = 60

/** A person the picker offers: a connection of hers. */
export type Pickable = { id: string; name: string; avatarUrl: string | null }

/**
 * Her connections, from the 1:1 rows the inbox already holds (so the picker costs no request): a direct row with a member
 * behind it. A deleted account (`departed`) and the host's row (a host's 1:1 may have no connection behind it, and the
 * database adds only connections, D3) are left out, and so is everybody in `exclude` (the members already in the group).
 * By name, so the list is the same each time she opens it.
 */
export function pickableMembers(rows: readonly InboxConversation[], exclude: ReadonlySet<string> = new Set()): Pickable[] {
  const seen = new Set<string>()
  const out: Pickable[] = []
  for (const row of rows) {
    if (row.kind !== 'direct' || row.departed || row.isHost || !row.memberId) continue
    if (exclude.has(row.memberId) || seen.has(row.memberId)) continue
    seen.add(row.memberId)
    out.push({ id: row.memberId, name: row.name, avatarUrl: row.avatarUrl })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

/** How many more a group can take: 30 minus the members it has (D4). */
export const roomLeft = (memberCount: number): number => Math.max(0, GROUP_MAX_MEMBERS - memberCount)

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
