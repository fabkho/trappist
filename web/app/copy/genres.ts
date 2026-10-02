import type { Genre } from '~/data/profile'

/**
 * The member's genre keys (app/data/profile.ts `GENRES`) as every screen says them. One list, so the
 * wizard, the profile and later the map's profile sheet can never disagree on a label.
 */
export const GENRE_LABELS = {
  'literarische-fiktion': 'Literarische Fiktion',
  klassiker: 'Klassiker',
  'krimi-thriller': 'Krimi & Thriller',
  'fantasy-sf': 'Fantasy & Science-Fiction',
  romance: 'Romance',
  'historischer-roman': 'Historischer Roman',
  sachbuch: 'Sachbuch',
  'biografie-memoir': 'Biografie & Memoir',
  lyrik: 'Lyrik',
  'young-adult': 'Young Adult',
  andere: 'Andere',
} as const satisfies Record<Genre, string>
