import type { Genre } from '~/data/profile'
import { namesOf } from './options'

/**
 * The chosen genres as they read, in the order she picked them: the label of each key (the Orga
 * keeps them, `app/copy/options.ts`; retired ones keep theirs), and for "andere" her own wording
 * (the plain label while she has not written one). The one place a genre list becomes text, so the
 * done screen, Mein Profil and the edit summary say the same thing.
 */
export function genreNames(genres: readonly Genre[], other: string | null | undefined): string[] {
  return namesOf('genre', genres, other)
}
