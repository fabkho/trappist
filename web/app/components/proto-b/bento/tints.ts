import type { Member } from '../shared'

/**
 * Jede Leserin bringt ihre eigene Farbe mit: abgeleitet aus ihrem Lieblingsgenre.
 * `bg` ist die Kachelfüllung, `soft` der noch hellere Verlaufspartner, `ink` die
 * Schrift darauf (immer über 4.5:1), `dot` der Akzentpunkt.
 */
export interface Tint {
  bg: string
  soft: string
  ink: string
  dot: string
}

const byGenre: Record<string, Tint> = {
  'Literarische Fiktion': { bg: '#F6E2D5', soft: '#FDF4EE', ink: '#7A4428', dot: '#C2693C' },
  Memoir: { bg: '#E1EAE1', soft: '#F2F7F2', ink: '#3C5A44', dot: '#6E9478' },
  'Historischer Roman': { bg: '#F3E7CB', soft: '#FBF5E7', ink: '#6B5423', dot: '#B79243' },
  'Magischer Realismus': { bg: '#E6E1F1', soft: '#F5F3FA', ink: '#4C4273', dot: '#8578BE' },
  Lyrik: { bg: '#F5DFE4', soft: '#FCF2F4', ink: '#78394D', dot: '#C07189' },
  'Natur & Umwelt': { bg: '#DFE9DA', soft: '#F2F7EF', ink: '#3D5836', dot: '#74976A' },
  Krimi: { bg: '#DEE4EF', soft: '#F1F4FA', ink: '#3A4A66', dot: '#6F87AE' },
}

const neutral: Tint = { bg: '#E7E4DC', soft: '#F6F4EF', ink: '#4D4840', dot: '#938B7E' }

export const tintOf = (m: Member): Tint => byGenre[m.genre] ?? neutral
