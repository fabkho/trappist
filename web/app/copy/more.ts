import { PET_NONE, type MoreAboutMe, type Pet, type ReadingFormat, type ReadingLanguage, type SubRange } from '~/data/more'
import { namesOf } from './options'

/**
 * "Mehr über dich" as every screen says it (SPEC.md §4.2): the wizard step,
 * Profil bearbeiten, her profile, the member sheet and the Orga's member page.
 * The reading languages' keys are the data layer's (`app/data/more.ts`), their
 * labels typed against them; drinks and hobbies are the Orga's lists
 * (`app/data/options.ts`), their labels in the database.
 */
export const READING_LANGUAGE_LABELS = {
  de: 'Deutsch',
  en: 'Englisch',
  mixed: 'Gemischt',
} as const satisfies Record<ReadingLanguage, string>

/** Lese-Format, as chips and on the profile. */
export const READING_FORMAT_LABELS = {
  print: 'Print/Buch',
  ebook: 'eBook',
  audio: 'Hörbuch',
} as const satisfies Record<ReadingFormat, string>

/** Haustiere: the emoji (decoration, hidden from a screen reader) and the word. */
export const PET_LABELS = {
  dog: { emoji: '🐶', name: 'Hund' },
  cat: { emoji: '🐱', name: 'Katze' },
  rabbit: { emoji: '🐰', name: 'Kaninchen' },
  bird: { emoji: '🐦', name: 'Vogel' },
  fish: { emoji: '🐠', name: 'Fisch' },
  horse: { emoji: '🐴', name: 'Pferd' },
  reptile: { emoji: '🦎', name: 'Reptil' },
  none: { emoji: '', name: 'Keine' },
} as const satisfies Record<Pet, { emoji: string; name: string }>

/** SuB-Höhe's chips (the lower bound belongs to the range: 20 is „20–50“). */
export const SUB_RANGE_LABELS = {
  lt20: 'unter 20',
  '20_50': '20–50',
  '50_100': '50–100',
  '100_200': '100–200',
  '200plus': '200+',
} as const satisfies Record<SubRange, string>

/** Her Lese-Formate as words, „Print/Buch, Hörbuch“. */
export function readingFormatNames(formats: readonly ReadingFormat[]): string[] {
  return formats.map((key) => READING_FORMAT_LABELS[key])
}

/** Her Haustiere as the profile reads them: „🐱 Katze“, or „Keine“. */
export function petNames(pets: readonly Pet[]): string[] {
  return pets.map((key) => (key === PET_NONE ? PET_LABELS.none.name : `${PET_LABELS[key].emoji} ${PET_LABELS[key].name}`))
}

/** SuB-Höhe in a row of Profil bearbeiten: the number she gave, else the range. */
export function subSizeShort(m: Pick<MoreAboutMe, 'subRange' | 'subCount'>): string {
  if (m.subCount !== null) return String(m.subCount)
  return m.subRange ? SUB_RANGE_LABELS[m.subRange] : ''
}

/** SuB-Höhe on a profile: „87 ungelesene Bücher“, „50–100 ungelesene Bücher“. */
export function subSizeLine(m: Pick<MoreAboutMe, 'subRange' | 'subCount'>): string {
  if (m.subCount === 1) return '1 ungelesenes Buch'
  const short = subSizeShort(m)
  return short ? `${short} ungelesene Bücher` : ''
}

/** Chosen keys as they read, "andere" as her own word (the labels: `app/copy/options.ts`). */
export function drinkNames(m: Pick<MoreAboutMe, 'drinks' | 'drinkOther'>): string[] {
  return namesOf('drink', m.drinks, m.drinkOther)
}

export function hobbyNames(m: Pick<MoreAboutMe, 'hobbies' | 'hobbyOther'>): string[] {
  return namesOf('hobby', m.hobbies, m.hobbyOther)
}

export const moreCopy = {
  /** Section labels, in the form and on the profile. */
  screens: 'Lieblings-Serien & Filme',
  screensHint: 'Such sie bei TMDB heraus, bis zu zehn passen hinein.',
  sub: 'SuB-Leichen',
  subHint: 'Bücher, die zu lange ungelesen rumliegen.',
  readingLanguage: 'Lesesprache',
  drinks: 'Drink der Wahl',
  drinksHint: 'Mehrere sind möglich',
  drinkOtherLabel: 'Dein Drink',
  drinkOtherPlaceholder: 'z. B. Chai Latte',
  emojis: 'Top 3 Lieblings-Emojis',
  /** On the profile, where the tile is half as wide. */
  emojisShort: 'Lieblings-Emojis',
  emojisPlaceholder: 'z. B. 📚☕🌿',
  emojisHint: 'Bis zu drei, mit der Emoji-Tastatur.',
  hobbies: 'Hobbys',
  hobbiesHint: 'Mehrere sind möglich',
  hobbyOtherLabel: 'Dein Hobby',
  hobbyOtherPlaceholder: 'z. B. Podcasts',
  /** Lese-Format, Haustiere and SuB-Höhe (test round 8): optional, after their neighbours. */
  readingFormat: 'Lese-Format',
  readingFormatHint: 'Mehrere sind möglich',
  pets: 'Haustiere',
  petsHint: 'Mehrere sind möglich',
  subSize: 'SuB-Höhe',
  subSizeHint: 'Wie viele ungelesene Bücher liegen bei dir? Schätzen reicht.',
  subCountLabel: 'Oder genau',
  subCountPlaceholder: 'z. B. 87',
  subCountUnit: 'Bücher',
  subCountHint: 'Mit einer Zahl wählt sich der Bereich von selbst.',
  /** Auto-Buy-Autor:innen (test round 8). */
  autobuy: 'Auto-Buy-Autor:innen',
  autobuyHint: 'Von wem kaufst du jedes Buch, ohne vorher reinzuschauen? Bis zu zehn, oder lass das Feld leer.',
  /** The two handles: only connected members see them. */
  online: 'Online',
  onlineNote: 'Sehen nur Mitglieder, mit denen du verbunden bist.',
  instagram: 'Instagram',
  instagramPlaceholder: '@deinname',
  goodreads: 'Goodreads oder READO',
  goodreadsPlaceholder: 'Dein Name dort oder der Link',
  goodreadsHint: 'Mit dem Link zu deinem Profil dort ist er auf deinem Profil antippbar.',
  /** Her READO and TikTok on the profile: @name, and what a screen reader says. */
  nameLink: (name: string) => `@${name}`,
  nameLabel: (name: string, site: string) => `@${name} auf ${site} öffnen`,
  /** Profil bearbeiten (P2) and the wizard: one field per platform. */
  reado: 'READO',
  readoPlaceholder: '@deinname',
  fable: 'Fable',
  bookie: 'Bookie',
  tiktok: 'TikTok',
  tiktokPlaceholder: '@deinname',
  /** Beruf (Profil bearbeiten, the wizard's about step). */
  job: 'Beruf',
  jobPlaceholder: 'z. B. Buchhändlerin',
  jobHint: 'Steht unter deinem Namen. Bis zu 60 Zeichen, kann leer bleiben.',
  /** The city she would like to live in for a while (Profil bearbeiten, the wizard's last step). */
  dreamCity: 'Würde gern leben in',
  dreamCityPlaceholder: 'z. B. Lissabon',
  dreamCityHint: 'Eine Stadt, in der du gern mal für eine Zeit leben würdest. Bis zu 60 Zeichen, kann leer bleiben.',
  /** On the profile. */
  instagramLink: (handle: string) => `@${handle}`,
  instagramLabel: (handle: string) => `@${handle} auf Instagram öffnen`,
  /** Her Goodreads/READO link: her name there when the link names her, else the site. */
  goodreadsLink: (site: 'Goodreads' | 'READO', name: string | null) => (name ? `${name} · ${site}` : site),
  goodreadsLabel: (site: 'Goodreads' | 'READO', name: string | null) =>
    name ? `${name} auf ${site} öffnen` : `Profil auf ${site} öffnen`,
  /** Fable and Bookie: a link to her profile there, no name to show. */
  profileLabel: (site: 'Fable' | 'Bookie') => `Profil auf ${site} öffnen`,
  /** Profil bearbeiten's summary line. */
  summary: (parts: number) => (parts === 1 ? '1 Angabe' : `${parts} Angaben`),
}
