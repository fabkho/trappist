import type { MapMember } from '../../data/members'
import type { Weekend } from '../../data/profile'

/**
 * The weekend filter (#13) and the empty state's rule (#10), as plain
 * functions so Vitest drives them in plain Node. `null` is "Alle".
 */

/**
 * Who is on the map under a filter: everybody linked to the weekend, the host
 * (Gastgeberin, at every weekend whether she picked it or not), and always
 * herself — her own pin is where the map starts from, even under a weekend she
 * did not attend.
 */
export function membersFor(members: MapMember[], weekendId: string | null): MapMember[] {
  if (!weekendId) return members
  return members.filter((m) => m.isMe || m.isHost || m.weekendIds.includes(weekendId))
}

/** SPEC.md §4.3: the empty state shows while fewer than two members are on the map. */
export const isLonely = (visible: MapMember[]) => visible.length < 2

/**
 * The chips after "Alle": the weekends she went to first, then the others,
 * each part in the catalogue's order (newest first).
 */
export function orderWeekends(weekends: Weekend[], own: string[]): Weekend[] {
  const mine = new Set(own)
  return [...weekends.filter((w) => mine.has(w.id)), ...weekends.filter((w) => !mine.has(w.id))]
}

/**
 * The weekends she was at herself, by id: their chips carry the mark (#13, docs/DESIGN.md §8).
 * The host is at every weekend, so none of them is hers to mark (same rule as the order above).
 */
export function ownWeekendIds(me: MapMember | null): string[] {
  return me && !me.isHost ? me.weekendIds : []
}

/**
 * A saved selection only comes back while its weekend still has a chip; a
 * retired or unknown one falls back to "Alle".
 */
export function restoreFilter(saved: string | null, weekends: Weekend[]): string | null {
  if (!saved) return null
  return weekends.some((w) => w.id === saved) ? saved : null
}
