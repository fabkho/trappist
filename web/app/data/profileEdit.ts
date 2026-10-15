import { normaliseInstagram, normaliseReado, normaliseTiktok, PLATFORMS, type Platform } from './more'
import type { PassableStep, ProfileField } from './profile'

/**
 * „Profil bearbeiten“ as one page of settings rows (docs/DESIGN.md §7): every field is a row of its own,
 * and a row's key is its name everywhere — the sheet it opens, `?feld=` in the address (old links and the
 * refusal's link reopen that row's sheet), the test ids. Framework-free, so Vitest drives it.
 */

/** Rows that open a sheet, in the order of the page. Geburtstag and Lesesprache change in their rows. */
export const EDIT_ROWS = [
  'photo',
  'name',
  'job',
  'city',
  'dreamcity',
  'bio',
  'weekends',
  'invite',
  'genres',
  'format',
  'top',
  'hate',
  'sub',
  'subsize',
  'autobuy',
  'recommend',
  'screens',
  'drinks',
  'hobbies',
  'pets',
  'emojis',
  ...PLATFORMS,
] as const
export type EditRow = (typeof EDIT_ROWS)[number]

/** The two that change in the row itself and save on change. */
export type InlineRow = 'birthday' | 'language'
/** Every row a refusal can be filed under. */
export type AnyRow = EditRow | InlineRow

export const isEditRow = (value: unknown): value is EditRow =>
  typeof value === 'string' && (EDIT_ROWS as readonly string[]).includes(value)

/** The groups of the page, in order; a refusal stands under its row's group. */
export const EDIT_GROUPS = ['about', 'read', 'books', 'more', 'links'] as const
export type EditGroup = (typeof EDIT_GROUPS)[number]

const GROUP_OF: Record<AnyRow, EditGroup> = {
  photo: 'about',
  name: 'about',
  job: 'about',
  birthday: 'about',
  city: 'about',
  dreamcity: 'about',
  bio: 'about',
  weekends: 'read',
  invite: 'read',
  genres: 'read',
  language: 'read',
  format: 'read',
  top: 'books',
  hate: 'books',
  sub: 'books',
  subsize: 'books',
  autobuy: 'books',
  recommend: 'books',
  screens: 'more',
  drinks: 'more',
  hobbies: 'more',
  pets: 'more',
  emojis: 'more',
  goodreads: 'links',
  reado: 'links',
  fable: 'links',
  bookie: 'links',
  instagram: 'links',
  tiktok: 'links',
}
export const groupOf = (row: AnyRow): EditGroup => GROUP_OF[row]

/**
 * Which row a refused write belongs to: the step it was made from and the field the database named. A write
 * with no field (the database gave no place for it) goes to the step's first row.
 */
export function rowOfRefusal(step: PassableStep, field: ProfileField | null): AnyRow {
  switch (step) {
    case 'about':
      if (field === 'birthDate') return 'birthday'
      // Both places live in the Wohnort row (its sheet holds the second one too).
      if (field === 'city' || field === 'city2') return 'city'
      if (field === 'job') return 'job'
      return 'name'
    case 'photo':
      return 'photo'
    case 'bio':
      return 'bio'
    case 'weekends-genre':
      return 'genres'
    case 'top':
      return 'top'
    case 'hate':
      return 'hate'
    case 'more':
      switch (field) {
        case 'books':
          return 'sub'
        case 'readingLanguage':
          return 'language'
        case 'readingFormats':
          return 'format'
        case 'pets':
          return 'pets'
        case 'subRange':
        case 'subCount':
          return 'subsize'
        case 'autobuyAuthors':
          return 'autobuy'
        case 'dreamCity':
          return 'dreamcity'
        case 'recommend':
          return 'recommend'
        case 'drinks':
        case 'drinkOther':
          return 'drinks'
        case 'hobbies':
        case 'hobbyOther':
          return 'hobbies'
        case 'emojis':
          return 'emojis'
        case 'goodreads':
        case 'reado':
        case 'fable':
        case 'bookie':
        case 'instagram':
        case 'tiktok':
          return field
        default:
          return 'screens'
      }
  }
}

/** Where an old `/profil/bearbeiten/<section>` (and a wizard step of a complete profile) leads: that section's first row. */
export function rowOfSection(section: unknown): EditRow | null {
  switch (section) {
    case 'photo':
      return 'photo'
    case 'about':
      return 'name'
    case 'bio':
      return 'bio'
    case 'weekends-genre':
      return 'genres'
    case 'top':
      return 'top'
    case 'hate':
      return 'hate'
    case 'more':
      return 'screens'
    default:
      return null
  }
}

/** The address of Profil bearbeiten, opening a row's sheet. */
export const editLink = (row?: EditRow) => (row ? `/profil/bearbeiten?feld=${row}` : '/profil/bearbeiten')

const NAME_OF: Record<Exclude<Platform, 'goodreads' | 'fable' | 'bookie'>, (input: string) => string | null> = {
  reado: normaliseReado,
  instagram: normaliseInstagram,
  tiktok: normaliseTiktok,
}

/**
 * The chips under an empty platform's field: the names she gave on other platforms (as the platform would keep
 * them: no `@`, no pasted address) that the target platform accepts, so she need not type them again. At most two, each once. Never a Goodreads
 * entry (a link, or a legacy name that leads nowhere) and never into Goodreads (a name there is no link). She
 * still presses „Sichern“: nothing is filled in by itself. `names` are the fields' values, stored or as typed.
 */
export function nameChips(
  platform: Platform,
  names: Partial<Record<Platform, string | null | undefined>>,
): string[] {
  // Goodreads, Fable and Bookie take the link to her profile, not a name.
  if (platform === 'goodreads' || platform === 'fable' || platform === 'bookie') return []
  if ((names[platform] ?? '').trim() !== '') return []
  const found = (Object.keys(NAME_OF) as (keyof typeof NAME_OF)[])
    .filter((other) => other !== platform)
    .map((other) => NAME_OF[other](names[other] ?? '') ?? '')
    // A name the target platform would not take (TikTok has no hyphen) is no use as a chip.
    .filter((name) => name !== '' && NAME_OF[platform](name) === name)
  return [...new Set(found)].slice(0, 2)
}
