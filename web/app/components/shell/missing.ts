import { weekendsFilled, type OwnProfile } from '../../data/profile'
import { shell } from '../../copy/shell'

/**
 * What the locked screens say is still missing, in the order the wizard asks.
 * The same facts the database checks in `complete_profile()`; this only words
 * them, it decides nothing.
 */
export function missingParts(p: OwnProfile | null): string[] {
  if (!p) return [shell.missing.about]
  const parts: string[] = []
  if (!p.name || !p.birthDate || !p.city) parts.push(shell.missing.about)
  // The host is at every weekend and picks none.
  if (!weekendsFilled(p)) parts.push(shell.missing.weekends)
  if (p.genres.length === 0 || (p.genres.includes('andere') && !p.genreOther)) parts.push(shell.missing.genres)
  if (p.topBooks.length === 0) parts.push(shell.missing.books)
  return parts.length > 0 ? parts : [shell.missing.nothing]
}
