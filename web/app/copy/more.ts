import type { MoreAboutMe, ReadingLanguage } from '~/data/more'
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
  screensHint: 'Such sie bei TMDB heraus: drei bis zehn, oder lass das Feld leer.',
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
