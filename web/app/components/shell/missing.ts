import type { OwnProfile } from '../../data/profile'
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
