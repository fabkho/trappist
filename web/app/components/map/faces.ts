import type { MapMember } from '~/data/members'
import type { LngLat } from './geo'

/**
 * The faces the map draws, one per place (Testrunde 10): a member with a second place appears at both
 * of them — the same face, at the second place in the same style, and either pin opens the same profile.
 * The keys and the folding on screen are the map's (`cluster.ts`); this is only what goes into it.
 *
 * Pure and framework-free, so Vitest drives it in plain Node (tests/map-helpers.test.ts).
 */

/**
 * One face of a member on the map. `key` names the place (`<id>#1` for the Wohnort, `<id>#2` for the
 * second place), so two places of one member are two points; `city` is the city of *that* pin, for its label.
 */
export type Face = { key: string; member: MapMember; city: string; lngLat: LngLat }

/** Every place of every member she may see: her Wohnort, and her second place when she gave one. */
export function memberFaces(members: MapMember[]): Face[] {
  return members.flatMap((member) => [
    { key: `${member.id}#1`, member, city: member.city, lngLat: [member.lng, member.lat] as LngLat },
    // The database keeps the three together, so a point without its city cannot arrive; the check is
    // the belt to the database's braces (a fixture of another branch may still write a half place).
    ...(member.lat2 != null && member.lng2 != null && member.city2
      ? [{ key: `${member.id}#2`, member, city: member.city2, lngLat: [member.lng2, member.lat2] as LngLat }]
      : []),
  ])
}

/**
 * The members of a folded group: both places of one member fall into the same cluster often, and the
 * circle must count her once („2 Mitglieder“, not two of her).
 */
export function clusterMembers(faces: Face[]): MapMember[] {
  return [...new Map(faces.map((face) => [face.member.id, face.member])).values()]
}
