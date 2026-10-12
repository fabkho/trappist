import type { OwnProfile, PassableStep } from '../../data/profile'
import { shell } from '../../copy/shell'

/**
 * What the locked screens say is still missing, in the order the wizard asks.
 * The same facts the database checks in `complete_profile()`; this only words
 * them, it decides nothing. Only her name, her birthday and her city are
 * required (spec 4.2): everything else is a bonus and never named here.
 */
export function missingParts(p: OwnProfile | null): string[] {
  if (!p) return [shell.missing.about]
  const parts: string[] = []
  if (!p.name || !p.birthDate || !p.city) parts.push(shell.missing.about)
  return parts.length > 0 ? parts : [shell.missing.nothing]
}

/** One optional part of her profile that is still empty, with the wizard step that fills it in. */
export type ProfileGap = { key: 'photo' | 'genres' | 'top' | 'bio'; step: PassableStep; label: string }

/**
 * What a complete profile still lacks of the parts that make it hers, in the order the wizard asks:
 * her photo, her genres, her Lieblingsbücher and her words. The one list "Profil vervollständigen" on
 * Mein Profil is built from; it decides nothing for the database (none of these is required), it only
 * says what she skipped. Empty once all four are there, and for a profile that does not exist.
 */
export function profileGaps(p: OwnProfile | null): ProfileGap[] {
  if (!p) return []
  const label = shell.profile.complete.gaps
  const gaps: ProfileGap[] = []
  if (!p.avatarUrl) gaps.push({ key: 'photo', step: 'photo', label: label.photo })
  if (p.genres.length === 0) gaps.push({ key: 'genres', step: 'weekends-genre', label: label.genres })
  if (p.topBooks.length === 0) gaps.push({ key: 'top', step: 'top', label: label.top })
  if (!p.bio?.trim()) gaps.push({ key: 'bio', step: 'bio', label: label.bio })
  return gaps
}
