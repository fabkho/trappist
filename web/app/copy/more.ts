import type { Drink, Hobby, MoreAboutMe, ReadingLanguage } from '~/data/more'

/**
 * "Mehr über dich" as every screen says it (SPEC.md §4.2): the wizard step,
 * Profil bearbeiten, her profile, the member sheet and the Orga's member page.
 * The keys are the data layer's (`app/data/more.ts`); the labels are typed
 * against them, so a key without a label does not build.
 */
export const READING_LANGUAGE_LABELS = {
  de: 'Deutsch',
  en: 'Englisch',
  mixed: 'Gemischt',
} as const satisfies Record<ReadingLanguage, string>

export const DRINK_LABELS = {
  kaffee: 'Kaffee',
  matcha: 'Matcha',
  tee: 'Tee',
  'red-bull': 'Red Bull',
  andere: 'Andere',
} as const satisfies Record<Drink, string>

export const HOBBY_LABELS = {
  laufen: 'Laufen',
  yoga: 'Yoga',
  wandern: 'Wandern',
  radfahren: 'Radfahren',
  schwimmen: 'Schwimmen',
  kochen: 'Kochen',
  backen: 'Backen',
  reisen: 'Reisen',
  handarbeit: 'Handarbeit',
  musik: 'Musik',
  fotografie: 'Fotografie',
  garten: 'Garten',
  malen: 'Malen',
  tanzen: 'Tanzen',
  andere: 'Andere',
} as const satisfies Record<Hobby, string>

/** Chosen keys as they read, "andere" as her own word. */
export function drinkNames(m: Pick<MoreAboutMe, 'drinks' | 'drinkOther'>): string[] {
  return m.drinks.map((key) => (key === 'andere' && m.drinkOther ? m.drinkOther : DRINK_LABELS[key]))
}

export function hobbyNames(m: Pick<MoreAboutMe, 'hobbies' | 'hobbyOther'>): string[] {
  return m.hobbies.map((key) => (key === 'andere' && m.hobbyOther ? m.hobbyOther : HOBBY_LABELS[key]))
}

export const moreCopy = {
  /** Section labels, in the form and on the profile. */
  screens: 'Top 3 Serien & Filme',
  screensTitle: (index: number) => `Titel ${index}`,
  screensPlaceholder: 'Serie oder Film',
  sub: 'SuB-Leichen',
  subHint: 'Bücher, die zu lange ungelesen rumliegen.',
  readingLanguage: 'Lesesprache',
  drinks: 'Drink der Wahl',
  drinksHint: 'Bis zu drei',
  drinksLimit: 'Höchstens drei Drinks.',
  drinkOtherLabel: 'Dein Drink',
  drinkOtherPlaceholder: 'z. B. Chai Latte',
  emojis: 'Top 3 Lieblings-Emojis',
  /** On the profile, where the tile is half as wide. */
  emojisShort: 'Lieblings-Emojis',
  emojisPlaceholder: 'z. B. 📚☕🌿',
  emojisHint: 'Bis zu drei, mit der Emoji-Tastatur.',
  hobbies: 'Hobbys',
  hobbiesHint: 'Bis zu fünf',
  hobbiesLimit: 'Höchstens fünf Hobbys.',
  hobbyOtherLabel: 'Dein Hobby',
  hobbyOtherPlaceholder: 'z. B. Podcasts',
  /** The two handles: only connected members see them. */
  online: 'Online',
  onlineNote: 'Sehen nur Mitglieder, mit denen du verbunden bist.',
  instagram: 'Instagram',
  instagramPlaceholder: '@deinname',
  goodreads: 'Goodreads oder READO',
  goodreadsPlaceholder: 'Dein Name dort oder der Link',
  goodreadsHint: 'Mit dem Link zu deinem Profil dort ist er auf deinem Profil antippbar.',
  /** On the profile. */
  instagramLink: (handle: string) => `@${handle}`,
  instagramLabel: (handle: string) => `@${handle} auf Instagram öffnen`,
  /** Her Goodreads/READO link: her name there when the link names her, else the site. */
  goodreadsLink: (site: 'Goodreads' | 'READO', name: string | null) => (name ? `${name} · ${site}` : site),
  goodreadsLabel: (site: 'Goodreads' | 'READO', name: string | null) =>
    name ? `${name} auf ${site} öffnen` : `Profil auf ${site} öffnen`,
  /** Profil bearbeiten's summary line. */
  summary: (parts: number) => (parts === 1 ? '1 Angabe' : `${parts} Angaben`),
}
