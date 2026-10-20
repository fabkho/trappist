import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarFacePath, avatarFaceUrl, avatarPathOfUrl, faceIsThere, resizeToFace } from './avatarFace'
import { failed, loaded, type Loaded } from './result'
import { moreFromRow, type Handles, type MoreAboutMe, type RecommendedBook, type Screen, type ScreenKind } from './more'

// ------------------------------------------------------------------ the wizard

/**
 * The wizard's steps in order (spec 4.2). Only `about` holds what a complete
 * profile needs (name, birthday, city); every other step is a bonus. `done` is
 * the screen after completion, never a step one passes. Leaving the last one,
 * `more`, completes the profile.
 */
export const WIZARD_STEPS = ['about', 'photo', 'weekends-genre', 'top', 'hate', 'bio', 'more', 'done'] as const
export type WizardStep = (typeof WIZARD_STEPS)[number]
/** A step a member can move past; recorded in `profiles.wizard_step`. */
export type PassableStep = Exclude<WizardStep, 'done'>

const OPTIONAL_STEPS: ReadonlySet<WizardStep> = new Set([
  'photo',
  'weekends-genre',
  'top',
  'hate',
  'bio',
  'more',
])

/** The last step: its "Weiter" (or "Überspringen") completes the profile. */
export const LAST_STEP: PassableStep = 'more'

/**
 * A genre key: one of the Orga's options (`app/data/options.ts`, kind `genre`) or `andere`. The
 * lists live in the database (`profile_options`), which refuses a key that is not offered
 * (`profiles_genres_known`); the labels come with them.
 */
export type Genre = string

export const BIO_MAX = 300
export const GENRE_OTHER_MAX = 40
export const BOOK_TITLE_MAX = 120
export const BOOK_AUTHOR_MAX = 80
/** The most books one list holds (Lieblingsbücher, Nicht meins, SuB-Leichen); `set_books` refuses more. */
export const BOOKS_MAX = 10
/** The places a book list keeps open for her: the same three she loves, offered as a nudge, never asked for. */
export const TOP_BOOKS_MIN = 3
export const NAME_MIN = 2
export const NAME_MAX = 40

/** The object path every photo is stored under, in the `avatars` bucket. */
/**
 * A fresh name for a member's photo: `{user_id}/avatar-<unix ms>.jpg`. The name *is* the version — a new photo is
 * a new object at a new URL, and nothing else changes it. (Before, the path stayed `avatar.jpg` and the URL
 * carried `?v=<profiles.updated_at>`, which any profile write bumped: 634 URLs for 94 photos in a day, each a
 * new 297 kB download. Photos stored before keep `avatar.jpg`, unchanged, until the next upload.)
 */
export const newAvatarPath = (userId: string, at: number = Date.now()) => `${userId}/avatar-${at}.jpg`

/**
 * What Storage and the browsers may keep of an avatar: a year. Safe because a
 * replacing upload keeps the same path and only the `?v=` (the profile's
 * `updated_at`) changes with it — the URL is what versions the picture, and a
 * new one is a miss for every cache anyway. Before this it was an hour, so
 * every face on every screen was fetched again every hour of the day
 * (web/AGENTS.md, "Storage images").
 */
export const AVATAR_CACHE_CONTROL = '31536000'

// ----------------------------------------------------------------------- types

/** `sub`: SuB-Leichen, the books lying unread too long ("Mehr über dich"). */
export type BookKind = 'top' | 'hate' | 'sub'
/** `cover`: the public URL of our stored copy of the cover; null or absent: none, the cloth is drawn. */
export type Book = { title: string; author: string | null; cover?: string | null; isbn?: string | null; blurb?: string | null }
export type BookInput = {
  title: string
  author?: string | null
  /**
   * The cover of the suggestion she picked (`BookSuggestion.cover`, a URL at Apple or Open Library). `setBooks`
   * has our server fetch and keep it once (Edge Function `books`), and saves the book with our copy; if that
   * fails the book is saved without one. Nothing needs passing for a book she already has: it keeps its cover.
   */
  coverSource?: string | null
  /** The picked suggestion's ISBN and Klappentext (`BookSuggestion`): saved with the book for the sheet other members open. */
  isbn?: string | null
  blurb?: string | null
}

/** A picked place: what `searchCities` returns fits, so does a stored one — her Wohnort and, optionally, her second place alike. */
export type Place = { name: string; lat: number; lng: number }

/**
 * One of the retreat weekends the wizard offers. A weekend is a numbered Volume („Volume 3“) or has a
 * title of its own („Weekend London“, owner's round r10): `volume` is null for the latter, and how it
 * reads is `weekendLabel()` (app/copy/volumes.ts) — the same rule the database keeps.
 */
export type Weekend = {
  id: string
  /** „Volume N“ for a Volume, the Orga's own title for a weekend without a number. */
  title: string | null
  /** The number members know a Volume by, or null for a weekend with a title of its own. */
  volume: number | null
  /** ISO date, `YYYY-MM-DD`. */
  startsOn: string
  endsOn: string
  location: string
}

/**
 * One of her Serien & Filme as it is written: a TMDB entry she picked (`kind`, `tmdbId`, `year`; the poster's TMDB
 * path as `posterSource`, which our server keeps a copy of when the list is saved) or a title as typed. `set_screens`
 * keeps the poster she already has for an entry that goes back without one.
 */
export type ScreenInput = {
  title: string
  kind?: ScreenKind | null
  tmdbId?: number | null
  year?: number | null
  posterSource?: string | null
}

/** The public half of "Mehr über dich" as it is written (SuB-Leichen and handles apart). */
export type MoreFields = Pick<
  MoreAboutMe,
  'readingLanguage' | 'drinks' | 'drinkOther' | 'emojis' | 'hobbies' | 'hobbyOther' | 'readingFormats' | 'pets' | 'subRange' | 'subCount'
> & {
  screens: ScreenInput[]
  /** The city she would like to live in (`profiles.dream_city`); left out (a write from before the field) it stays as it is. */
  dreamCity?: string | null
}

/**
 * The six external links as written (`set_handles` replaces all of them at once, so every key is sent; blank or
 * null is "none"). The database normalises each and refuses what is no name or link.
 */
export type HandlesInput = {
  instagram: string | null
  goodreads: string | null
  reado: string | null
  tiktok: string | null
  fable: string | null
  bookie: string | null
}

/** One Auto-Buy-Autor:in as it is written (`set_autobuy_authors`); a blank name is a place left empty. */
export type AutobuyAuthorInput = { name: string; olKey?: string | null; topWork?: string | null }

/**
 * The step "Mehr über dich" as one write (`saveMore`). `autobuyAuthors` is the whole list; left out (a write still
 * waiting in the queue from before the field) it leaves the stored list as it is.
 */
export type MoreInput = MoreFields &
  HandlesInput & {
    subBooks: BookInput[]
    autobuyAuthors?: AutobuyAuthorInput[]
    /** The recommended book: null removes it, left out (a write from before the field) it stays as it is. */
    recommend?: RecommendInput | null
  }

/**
 * The book she would recommend as it is written (`set_recommended_book`): the book as `BookInput` has it (a picked
 * suggestion's cover is kept by our server first) and her sentence why.
 */
export type RecommendInput = BookInput & { note?: string | null }

const moreColumns = (more: Omit<MoreFields, 'screens'>) => ({
  ...(more.dreamCity === undefined ? {} : { dream_city: more.dreamCity?.trim() || null }),
  reading_language: more.readingLanguage,
  drinks: more.drinks,
  drink_other: more.drinks.includes('andere') ? more.drinkOther : null,
  emojis: more.emojis,
  hobbies: more.hobbies,
  hobby_other: more.hobbies.includes('andere') ? more.hobbyOther : null,
  reading_formats: more.readingFormats,
  pets: more.pets,
  sub_range: more.subRange,
  sub_count: more.subCount,
})

export type OwnProfile = {
  id: string
  name: string | null
  /**
   * Her date of birth, ISO `YYYY-MM-DD`; null before she gave it. Hers only:
   * read through `own_birth_date()`, never out of the table, and nobody else
   * ever sees it (they see `ageFrom`, computed by the database).
   */
  birthDate: string | null
  /** City display name. `lat`/`lng` are the jittered pin, never the centre that was sent. */
  city: string | null
  lat: number | null
  lng: number | null
  /**
   * Her second place (Zweitwohnsitz, "zweite Heimat"), optional, in the same shape as `city`:
   * `lat2`/`lng2` are its own jittered pin (~2 km around the centre she picked). The three go
   * together: either all of them are null or none.
   */
  city2: string | null
  lat2: number | null
  lng2: number | null
  /** Any number of distinct keys once chosen; empty before. */
  genres: Genre[]
  /** Her own wording, kept exactly when `genres` contains `andere`. */
  genreOther: string | null
  bio: string | null
  /** Her Beruf (`profiles.job`): free text of at most `JOB_MAX` characters, shown under her name; null when not given. */
  job: string | null
  avatarPath: string | null
  /** Public URL of the photo, versioned so a replaced photo is fetched anew; null without one. */
  avatarUrl: string | null
  topBooks: Book[]
  hateBooks: Book[]
  /** "Mehr über dich", the public half (empty lists and nulls when not given). */
  more: MoreAboutMe
  /** Her six external links: only members she is connected with see them. */
  handles: Handles
  /** Every weekend she is linked to, retired ones included. */
  weekendIds: string[]
  /**
   * Her weekends as she sees them, newest first: the ones she got from her
   * invite code(s) or from the Orga. Retired weekends are not readable to members
   * and left out (their ids stay in `weekendIds`). She never sets them herself.
   */
  weekends: Weekend[]
  /** The furthest step she has moved past (saved or skipped). */
  wizardStep: PassableStep | null
  completedAt: string | null
  isComplete: boolean
  /**
   * She is the host (Gastgeberin, `accounts.is_host`): at every weekend, so she
   * picks none and her profile shows one line instead of weekend chips.
   */
  isHost: boolean
  /**
   * An admin who hid her profile from members (`accounts.hidden`, Einstellungen):
   * her profile tab says so. Always false for a member.
   */
  isHidden: boolean
}

/** The keys `complete_profile()` names when something required is missing. */
export type MissingField =
  | 'name'
  | 'birth_date'
  | 'city'
  | 'genres'
  | 'genre_other'
  | 'top_books'

/** Which input a sentence belongs to, so a screen can put it under that field. */
export type ProfileField =
  | 'name'
  | 'birthDate'
  | 'city'
  | 'city2'
  | 'genres'
  | 'genreOther'
  | 'bio'
  | 'job'
  | 'books'
  | 'invite'
  | 'avatar'
  // "Mehr über dich"
  | 'screens'
  | 'readingLanguage'
  | 'drinks'
  | 'drinkOther'
  | 'emojis'
  | 'hobbies'
  | 'hobbyOther'
  | 'readingFormats'
  | 'pets'
  | 'subRange'
  | 'subCount'
  | 'autobuyAuthors'
  | 'dreamCity'
  | 'recommend'
  | 'instagram'
  | 'goodreads'
  | 'reado'
  | 'tiktok'
  | 'fable'
  | 'bookie'

/** A write: nothing comes back but whether it worked, and if not, where. */
export type Saved = { error: string | null; field: ProfileField | null }

/**
 * A book list saved: the list as the database now holds it, with each cover's URL (null when it could not be read
 * back, or when the save was refused). The screens show these rather than what was sent: a picked cover only
 * exists once our server has kept it.
 */
export type SavedBooks = Saved & { books: Book[] | null }

/** "Mehr über dich" saved: its SuB-Leichen and the posters of its titles as now stored (null as for `SavedBooks`). */
export type SavedMore = Saved & { subBooks: Book[] | null; screens: Screen[] | null; recommend?: RecommendedBook | null }

export type Completion =
  | { completedAt: string; error: null; missing: [] }
  | { completedAt: null; error: string; missing: MissingField[] }

// ------------------------------------------------------------------ the rules

const isLeapYear = (year: number) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
const pad = (n: number, width = 2) => String(n).padStart(width, '0')
const isoDay = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`

/** `YYYY-MM-DD` as numbers, or null when it is not a real day. */
export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { year, month, day }
}


/**
 * The calendar day in Germany, as `YYYY-MM-DD` (`Europe/Berlin`): the day
 * `public.age_from()` counts on, whatever the device's zone. The app's Berlin
 * clock: a member in Los Angeles is a day behind here, and around a birthday
 * her own profile and the sheet would disagree for hours.
 */
export function berlinDay(at: Date = new Date()): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/**
 * Her birthday in `year`, as `public.birthday_in()` places it: born on 29
 * February, she has it on the 28th in a common year.
 */
export function birthdayIn(birthDate: string, year: number): string {
  const born = parseIsoDate(birthDate)
  if (!born) throw new Error(`Not a date: ${birthDate}`)
  if (born.month === 2 && born.day === 29 && !isLeapYear(year)) return isoDay(year, 2, 28)
  return isoDay(year, born.month, born.day)
}

/**
 * Age as the app shows it (spec 9: exactly), the same sum as
 * `public.age_from()`: completed years, turning on her birthday.
 */
export function ageFrom(birthDate: string, today: Date = new Date()): number {
  const born = parseIsoDate(birthDate)
  if (!born) throw new Error(`Not a date: ${birthDate}`)
  const day = berlinDay(today)
  const year = Number(day.slice(0, 4))
  return year - born.year - (day < birthdayIn(birthDate, year) ? 1 : 0)
}

/**
 * The dates of birth the database accepts today (`birth_date_out_of_range`):
 * 18 to 99 years old. `earliest` is the oldest (99 until tomorrow), `latest`
 * the youngest (18 today); both ISO, inclusive, for a date input's min and max.
 */
export function birthDateRange(today: Date = new Date()): { earliest: string; latest: string } {
  // The German day, as the database checks the range (age_from): 18 to 99 on that day.
  const [year, month, day] = berlinDay(today).split('-').map(Number) as [number, number, number]
  // The day she turns 18 today: born 18 years ago today (29 February → the 28th).
  const latest = month === 2 && day === 29 && !isLeapYear(year - 18) ? isoDay(year - 18, 2, 28) : isoDay(year - 18, month, day)
  // 100 years ago tomorrow is the oldest date that is still 99 today.
  const hundred = new Date(Date.UTC(year - 100, month - 1, day))
  if (hundred.getUTCMonth() !== month - 1) hundred.setUTCDate(0)
  hundred.setUTCDate(hundred.getUTCDate() + 1)
  const earliest = isoDay(hundred.getUTCFullYear(), hundred.getUTCMonth() + 1, hundred.getUTCDate())
  return { earliest, latest }
}

/** Whether `birthDate` is a real day the database accepts today (18 to 99). */
export function birthDateInRange(birthDate: string, today: Date = new Date()): boolean {
  if (!parseIsoDate(birthDate)) return false
  const { earliest, latest } = birthDateRange(today)
  return birthDate >= earliest && birthDate <= latest
}

type StepFacts = Pick<
  OwnProfile,
  | 'name'
  | 'birthDate'
  | 'city'
  | 'genres'
  | 'genreOther'
  | 'topBooks'
  | 'wizardStep'
  | 'completedAt'
>


/** Whether a step holds what the profile needs from it. Only `about` needs anything; the rest are bonuses. */
export function stepIsFilled(step: WizardStep, p: StepFacts): boolean {
  if (step === 'about') return !!p.name && !!p.birthDate && !!p.city
  return OPTIONAL_STEPS.has(step) || step === 'done'
}

/**
 * Where the wizard picks up when a member comes back (#7: "leaving mid-wizard
 * and returning resumes where it left off").
 *
 * - A complete profile is `done`.
 * - Otherwise the first step that is either not passed yet or required and
 *   still unfilled. "Passed" is everything up to `wizardStep`, which the
 *   screens record when she leaves a step forwards, saved or skipped. So a
 *   skipped photo is not asked for again, and a required step left empty is.
 * - Every step passed but not complete (completion failed or never ran) lands
 *   on `more`, the last step, whose "Weiter" completes the profile.
 */
export function resumeStep(p: StepFacts): WizardStep {
  if (p.completedAt) return 'done'
  const passed = p.wizardStep ? WIZARD_STEPS.indexOf(p.wizardStep) : -1
  for (const [index, step] of WIZARD_STEPS.entries()) {
    if (step === 'done') break
    if (index > passed || !stepIsFilled(step, p)) return step
  }
  return LAST_STEP
}

// ------------------------------------------------------------- German errors

const MISSING_LABELS: Record<MissingField, string> = {
  name: 'Name',
  birth_date: 'Geburtsdatum',
  city: 'Wohnort',
  genres: 'mindestens ein Lieblingsgenre',
  genre_other: 'dein eigenes Genre',
  top_books: 'mindestens drei Lieblingsbücher',
}

function listGerman(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}

/** The keys out of "profile_incomplete: birth_date, top_books". */
export function parseMissing(message: string): MissingField[] {
  const match = message.match(/profile_incomplete:\s*([a-z_,\s]+)/)
  if (!match) return []
  return match[1]
    .split(',')
    .map((key) => key.trim())
    .filter((key): key is MissingField => key in MISSING_LABELS)
}

const SOMETHING_WRONG = 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'

/**
 * Every refusal the profile can meet, keyed by what the database raises (an
 * exception message or a constraint name) or what storage answers, with the
 * field it belongs to. Order matters only where one key contains another.
 */
const RULES: Array<{ match: string; field: ProfileField | null; sentence: string }> = [
  // Before the lists' own rules: `books_title_len` is a part of `recommended_books_title_len`.
  { match: 'profiles_dream_city_len', field: 'dreamCity', sentence: 'Die Stadt darf höchstens 60 Zeichen lang sein.' },
  { match: 'dream_city_too_long', field: 'dreamCity', sentence: 'Die Stadt darf höchstens 60 Zeichen lang sein.' },
  { match: 'recommended_books_title_len', field: 'recommend', sentence: 'Der Titel muss zwischen 1 und 200 Zeichen lang sein.' },
  { match: 'recommended_books_author_len', field: 'recommend', sentence: 'Der Autor darf höchstens 200 Zeichen lang sein.' },
  { match: 'recommended_books_note_len', field: 'recommend', sentence: 'Dein Satz darf höchstens 200 Zeichen lang sein.' },
  { match: 'recommended_books_', field: 'recommend', sentence: 'Das Buch konnte nicht gespeichert werden.' },
  { match: 'recommend_item_invalid', field: 'recommend', sentence: 'Das Buch ist nicht lesbar.' },
  {
    match: 'birth_date_out_of_range',
    field: 'birthDate',
    sentence: 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
  },
  {
    match: 'profiles_birth_date_sane',
    field: 'birthDate',
    sentence: 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
  },
  { match: 'profiles_name_len', field: 'name', sentence: 'Dein Name braucht 2 bis 40 Zeichen.' },
  {
    match: 'location_outside_germany',
    field: 'city',
    sentence: 'Bitte wähle einen Ort in Deutschland.',
  },
  {
    match: 'profiles_location_complete',
    field: 'city',
    sentence: 'Bitte wähle deinen Ort aus der Liste.',
  },
  { match: 'profiles_city_len', field: 'city', sentence: 'Bitte wähle deinen Ort aus der Liste.' },
  {
    match: 'profiles_location2_complete',
    field: 'city2',
    sentence: 'Bitte wähle deinen zweiten Ort aus der Liste.',
  },
  { match: 'profiles_city2_len', field: 'city2', sentence: 'Bitte wähle deinen zweiten Ort aus der Liste.' },
  {
    match: 'profiles_genres_count',
    field: 'genres',
    sentence: 'Bitte wähle Genres aus der Liste.',
  },
  {
    match: 'profiles_genres_known',
    field: 'genres',
    sentence: 'Bitte wähle Genres aus der Liste.',
  },
  {
    match: 'profiles_genres_distinct',
    field: 'genres',
    sentence: 'Jedes Genre kannst du nur einmal wählen.',
  },
  {
    match: 'profiles_genre_other_required',
    field: 'genreOther',
    sentence: 'Bitte schreib dazu, welches Genre du meinst.',
  },
  {
    match: 'profiles_genre_other_len',
    field: 'genreOther',
    sentence: 'Dein Genre darf höchstens 40 Zeichen lang sein.',
  },
  {
    match: 'profiles_bio_len',
    field: 'bio',
    sentence: 'Dein Text darf höchstens 300 Zeichen lang sein.',
  },
  {
    match: 'books_title_len',
    field: 'books',
    sentence: 'Jedes Buch braucht einen Titel mit höchstens 120 Zeichen.',
  },
  {
    match: 'books_author_len',
    field: 'books',
    sentence: 'Der Name der Autorin oder des Autors darf höchstens 80 Zeichen lang sein.',
  },
  { match: 'books_too_many', field: 'books', sentence: 'Höchstens zehn Bücher pro Liste.' },
  {
    match: 'top_books_required',
    field: 'books',
    sentence: 'Mindestens drei Lieblingsbücher gehören zu deinem Profil.',
  },
  // "Mehr über dich" (constraint names; the database's own rules).
  { match: 'profiles_top_screens_valid', field: 'screens', sentence: 'Bis zu zehn verschiedene Titel, jeder höchstens 120 Zeichen lang.' },
  { match: 'screens_duplicate', field: 'screens', sentence: 'Jede Serie und jeden Film kannst du nur einmal wählen.' },
  { match: 'screens_too_many', field: 'screens', sentence: 'Höchstens zehn Serien und Filme.' },
  { match: 'screens_title_len', field: 'screens', sentence: 'Jeder Titel darf höchstens 120 Zeichen lang sein.' },
  { match: 'profiles_reading_language_known', field: 'readingLanguage', sentence: 'Bitte wähle Deutsch, Englisch oder gemischt.' },
  { match: 'profiles_drinks_count', field: 'drinks', sentence: 'Wähle mindestens einen Drink.' },
  { match: 'profiles_drinks_known', field: 'drinks', sentence: 'Bitte wähle Drinks aus der Liste.' },
  { match: 'profiles_drinks_distinct', field: 'drinks', sentence: 'Jeden Drink kannst du nur einmal wählen.' },
  { match: 'profiles_drink_other_required', field: 'drinkOther', sentence: 'Bitte schreib dazu, welchen Drink du meinst.' },
  { match: 'profiles_drink_other_len', field: 'drinkOther', sentence: 'Dein Drink darf höchstens 40 Zeichen lang sein.' },
  { match: 'profiles_emojis_valid', field: 'emojis', sentence: 'Bis zu drei verschiedene Emojis, nur Emojis.' },
  { match: 'profiles_hobbies_count', field: 'hobbies', sentence: 'Wähle mindestens ein Hobby.' },
  { match: 'profiles_hobbies_known', field: 'hobbies', sentence: 'Bitte wähle Hobbys aus der Liste.' },
  { match: 'profiles_hobbies_distinct', field: 'hobbies', sentence: 'Jedes Hobby kannst du nur einmal wählen.' },
  { match: 'profiles_hobby_other_required', field: 'hobbyOther', sentence: 'Bitte schreib dazu, welches Hobby du meinst.' },
  { match: 'profiles_hobby_other_len', field: 'hobbyOther', sentence: 'Dein Hobby darf höchstens 40 Zeichen lang sein.' },
  { match: 'profiles_reading_formats_valid', field: 'readingFormats', sentence: 'Bitte wähle Print, eBook oder Hörbuch, jedes nur einmal.' },
  { match: 'profiles_pets_valid', field: 'pets', sentence: 'Bitte wähle Haustiere aus der Liste, jedes nur einmal.' },
  { match: 'profiles_pets_none_alone', field: 'pets', sentence: '„Keine“ und ein Haustier passen nicht zusammen.' },
  { match: 'profiles_sub_range_known', field: 'subRange', sentence: 'Bitte wähle einen der Bereiche.' },
  { match: 'autobuy_too_many', field: 'autobuyAuthors', sentence: 'Höchstens zehn Autor:innen.' },
  { match: 'autobuy_duplicate', field: 'autobuyAuthors', sentence: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.' },
  { match: 'autobuy_name_len', field: 'autobuyAuthors', sentence: 'Jeder Name muss zwischen 1 und 120 Zeichen lang sein.' },
  { match: 'autobuy_ol_key_shape', field: 'autobuyAuthors', sentence: 'Das ist kein gültiger Eintrag aus der Suche.' },
  { match: 'autobuy_top_work_len', field: 'autobuyAuthors', sentence: 'Das bekannteste Werk darf höchstens 200 Zeichen lang sein.' },
  { match: 'autobuy_items_invalid', field: 'autobuyAuthors', sentence: 'Die Liste der Autor:innen ist nicht lesbar.' },
  { match: 'profiles_sub_count_range', field: 'subCount', sentence: 'Die Zahl deiner ungelesenen Bücher muss zwischen 0 und 9999 liegen.' },
  { match: 'profiles_sub_count_matches', field: 'subCount', sentence: 'Die Zahl passt nicht zum gewählten Bereich.' },
  {
    match: 'instagram_invalid',
    field: 'instagram',
    sentence: 'Das ist kein Instagram-Name. Erlaubt sind Buchstaben, Ziffern, Punkt und Unterstrich, bis zu 30 Zeichen.',
  },
  { match: 'goodreads_too_long', field: 'goodreads', sentence: 'Dein Goodreads-Eintrag darf höchstens 40 Zeichen lang sein.' },
  {
    match: 'goodreads_link_invalid',
    field: 'goodreads',
    sentence: 'Das ist kein Link zu Goodreads. Trag den Link zu deinem Profil dort ein.',
  },
  {
    match: 'reado_invalid',
    field: 'reado',
    sentence: 'Das ist kein READO-Name. Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich, bis zu 40 Zeichen.',
  },
  {
    match: 'tiktok_invalid',
    field: 'tiktok',
    sentence: 'Das ist kein TikTok-Name. Erlaubt sind Buchstaben, Ziffern, Punkt und Unterstrich, 2 bis 24 Zeichen, am Ende kein Punkt.',
  },
  {
    match: 'fable_invalid',
    field: 'fable',
    sentence: 'Das ist kein Link zu einem Fable-Profil. Trag den Link ein, so wie fable.co/fabler/dein-name-123456789.',
  },
  {
    match: 'bookie_invalid',
    field: 'bookie',
    sentence: 'Das ist kein Bookie-Name. Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich, bis zu 40 Zeichen, oder der Link zu deinem Profil.',
  },
  // Beruf: the trigger's own sentence first, the constraint behind it.
  { match: 'job_too_long', field: 'job', sentence: 'Dein Beruf darf höchstens 60 Zeichen lang sein.' },
  { match: 'profiles_job_len', field: 'job', sentence: 'Dein Beruf darf höchstens 60 Zeichen lang sein.' },
  // Redeeming another weekend's code (Profil bearbeiten, "Einladungscode einlösen").
  { match: 'invite_code_required', field: 'invite', sentence: 'Bitte gib einen Einladungscode ein.' },
  { match: 'invite_code_invalid', field: 'invite', sentence: 'Diesen Einladungscode kennen wir nicht.' },
  {
    match: 'invite_code_no_weekend',
    field: 'invite',
    sentence: 'Dieser Code gehört zu keinem Wochenende. Frag die Orga nach dem Code deines Wochenendes.',
  },
  {
    match: 'invite_weekend_already_yours',
    field: 'invite',
    sentence: 'Dieses Wochenende gehört schon zu deinem Profil.',
  },
  { match: 'invite_code_expired', field: 'invite', sentence: 'Dieser Einladungscode ist abgelaufen.' },
  {
    match: 'invite_code_exhausted',
    field: 'invite',
    sentence: 'Dieser Einladungscode ist schon aufgebraucht.',
  },
  { match: 'invite_code_revoked', field: 'invite', sentence: 'Dieser Einladungscode gilt nicht mehr.' },
  {
    match: 'profile_field_required',
    field: null,
    sentence: 'Name, Geburtsdatum und Wohnort gehören zu deinem Profil und können nicht leer bleiben.',
  },
  // Storage's own wording for the bucket's limits (supabase/migrations, avatars).
  {
    match: 'mime type',
    field: 'avatar',
    sentence: 'Bitte wähle ein Foto im Format JPEG oder WebP.',
  },
  {
    match: 'exceeded the maximum allowed size',
    field: 'avatar',
    sentence: 'Das Foto ist zu groß. Es darf höchstens 2 MB haben.',
  },
  { match: 'not_signed_in', field: null, sentence: 'Bitte melde dich noch einmal an.' },
  // A banned member's old token, refused before anything runs (api_request_guard).
  {
    match: 'account_banned',
    field: null,
    sentence: 'Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.',
  },
  { match: 'jwt expired', field: null, sentence: 'Bitte melde dich noch einmal an.' },
  {
    match: 'failed to fetch',
    field: null,
    sentence: 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.',
  },
  {
    match: 'fetch failed',
    field: null,
    sentence: 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.',
  },
  {
    // Safari's word for a request that never reached the server.
    match: 'load failed',
    field: null,
    sentence: 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.',
  },
  {
    match: 'network',
    field: null,
    sentence: 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.',
  },
]

const OFFLINE = 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.'
const SIGN_IN_AGAIN = 'Bitte melde dich noch einmal an.'

/**
 * Whether a failed write is worth sending again unchanged: no connection, an
 * expired session (it is refreshed meanwhile) or something the database did
 * not explain. A refusal it did explain (a rule, a missing minimum) stays a
 * refusal however often it is sent; that one goes back to her.
 */
export function isRetryable(saved: Saved): boolean {
  if (!saved.error) return false
  if (saved.field) return false
  return saved.error === OFFLINE || saved.error === SIGN_IN_AGAIN || saved.error === SOMETHING_WRONG
}

/** German sentence and field for a refusal from the database or storage. */
export function explainProfileError(message: string): { sentence: string; field: ProfileField | null } {
  const missing = parseMissing(message)
  if (missing.length > 0) {
    return {
      sentence: `Für dein Profil fehlt noch: ${listGerman(missing.map((key) => MISSING_LABELS[key]))}.`,
      field: null,
    }
  }
  const m = message.toLowerCase()
  const rule = RULES.find((r) => m.includes(r.match))
  return rule ? { sentence: rule.sentence, field: rule.field } : { sentence: SOMETHING_WRONG, field: null }
}

/** Just the sentence, like `translateAuthError`. */
export function translateProfileError(message: string): string {
  return explainProfileError(message).sentence
}

// ----------------------------------------------------------------- the calls

type ProfileRow = {
  id: string
  name: string | null
  city: string | null
  lat: number | null
  lng: number | null
  city2: string | null
  lat2: number | null
  lng2: number | null
  genres: Genre[] | null
  genre_other: string | null
  bio: string | null
  job: string | null
  avatar_path: string | null
  wizard_step: PassableStep | null
  completed_at: string | null
  updated_at: string
  books: Array<{ kind: BookKind; position: number; title: string; author: string | null; cover: string | null }>
  /** Her Serien & Filme, as the embedded rows come (order by `position` is the reader's). */
  screens: Array<{ position: number; title: string; kind: string | null; tmdb_id: number | null; year: number | null; poster: string | null }>
  reading_language: string | null
  drinks: string[] | null
  drink_other: string | null
  emojis: string[] | null
  hobbies: string[] | null
  hobby_other: string | null
  reading_formats: string[] | null
  pets: string[] | null
  sub_range: string | null
  sub_count: number | null
  /** Her Auto-Buy-Autor:innen, as the embedded rows come (the reader orders them by `position`). */
  autobuy_authors: Array<{ position: number; name: string; ol_key: string | null; top_work: string | null }>
  dream_city: string | null
  /** The recommended book: one row (or none) — PostgREST embeds a one-to-one as an object. */
  recommended_books: { title: string; author: string | null; cover: string | null; isbn: string | null; blurb: string | null; note: string | null } | null
  profile_weekends: Array<{ weekend_id: string; weekends: WeekendRow | null }>
}

type WeekendRow = { id: string; title: string | null; volume: number | null; starts_on: string; ends_on: string; location: string }

const weekendFrom = (w: WeekendRow): Weekend => ({
  id: w.id,
  title: w.title,
  volume: w.volume,
  startsOn: w.starts_on,
  endsOn: w.ends_on,
  location: w.location,
})

/**
 * As the profile and Profil bearbeiten list them: the Volumes first, ascending by their number, then
 * the weekends with a title of their own, newest first.
 */
const byWeekend = (a: Weekend, b: Weekend) =>
  a.volume != null && b.volume != null
    ? a.volume - b.volume
    : a.volume != null
      ? -1
      : b.volume != null
        ? 1
        : b.startsOn.localeCompare(a.startsOn)

// Her links with the weekend each points at; a retired weekend is not readable
// to members and comes back as null.
const PROFILE_COLUMNS =
  'id, name, city, lat, lng, city2, lat2, lng2, genres, genre_other, bio, job, avatar_path, wizard_step, ' +
  'reading_language, drinks, drink_other, emojis, hobbies, hobby_other, reading_formats, pets, sub_range, sub_count, dream_city, ' +
  'completed_at, updated_at, books(kind, position, title, author, cover), ' +
  'screens(position, title, kind, tmdb_id, year, poster), ' +
  'autobuy_authors(position, name, ol_key, top_work), ' +
  'recommended_books(title, author, cover, isbn, blurb, note), ' +
  'profile_weekends(weekend_id, weekends(id, title, volume, starts_on, ends_on, location))'

const saved = (): Saved => ({ error: null, field: null })
const refused = (message: string): Saved => {
  const { sentence, field } = explainProfileError(message)
  return { error: sentence, field }
}

/**
 * The public URL of a stored cover or poster (`books.cover`, a screen poster: a path in the bucket `covers`).
 * The name is a hash of where the picture came from, so a URL never changes its picture: no version needed.
 */
export function coverPublicUrl(client: SupabaseClient, path: string): string {
  return client.storage.from('covers').getPublicUrl(path).data.publicUrl
}

/** How long saving a list waits for our server to keep a picked cover before it saves the book without. */
export const COVER_STORE_WAIT_MS = 6000

/** A path the bucket `covers` holds a book cover under (`books_cover_path`). */
const BOOK_COVER_PATH = /^books\/[0-9a-f]{32}\.(jpg|png|webp)$/
/** …and a poster (`screens_poster_path`). */
const SCREEN_POSTER_PATH = /^screens\/[0-9a-f]{32}\.(jpg|png|webp)$/

/** Resolves to the value of `work`, or to `fallback` when it fails or takes longer than `ms`. */
async function within<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([work, new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)))])
  } catch {
    return fallback
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The public URL of a photo: the object's path, nothing else. No version query — the path changes when the
 * photo does (`newAvatarPath`), and only then, so every cache (CDN, browser, service worker) keeps the
 * picture for as long as it is the same photo.
 */
export function avatarPublicUrl(client: SupabaseClient, path: string): string {
  return client.storage.from('avatars').getPublicUrl(path).data.publicUrl
}

/**
 * Everything the profile wizard, the profile tab and the gate need, against the
 * signed-in member's own row. Framework-free like `createAuth`: the stores own
 * state, this owns the calls and their German. Every rule (lengths, age,
 * jitter, who may write what, completion) is the database's; nothing here
 * decides one, it only sends, reads back and translates.
 */
export function createProfile(client: SupabaseClient) {
  async function ownId(): Promise<string | null> {
    const { data } = await client.auth.getSession()
    return data.session?.user.id ?? null
  }

  /**
   * Writes the small face of her photo (`avatar-….jpg`) into `avatar-…-256.jpg` next to it
   * (`avatarFace.ts`): the picture every 40 px pin, avatar and list row draws.
   * The stored photo keeps its own, bigger object for the viewer. Its answer is
   * only ever "it is there" or "it is not": nothing of hers depends on it, a
   * missing face falls back to the stored photo.
   */
  async function storeAvatarFace(photoPath: string, face: Blob): Promise<boolean> {
    const path = avatarFacePath(photoPath)
    if (!path) return false
    const { error } = await client.storage
      .from('avatars')
      .upload(path, face, { upsert: true, contentType: 'image/jpeg', cacheControl: AVATAR_CACHE_CONTROL })
    return !error
  }

  /**
   * Makes the face of a photo that was stored before faces existed — on her own
   * phone, once per photo: the free plan resizes nothing on the server, so the
   * only place that can is the member who has the picture (and it is usually
   * already in her browser's cache from the screen she is on). Called at the
   * start of the app; quiet about everything (offline, no canvas, a refused
   * upload): the screens keep drawing the stored photo, exactly as before.
   */
  async function healAvatarFace(photoUrl: string): Promise<void> {
    const faceUrl = avatarFaceUrl(photoUrl)
    const photoPath = avatarPathOfUrl(photoUrl)
    if (!faceUrl || !photoPath || typeof fetch !== 'function') return
    // A 404 here is the whole point: the face is not there yet. The service worker
    // keeps a yes for a month (app/utils/storageCache.ts), so this costs a request
    // only the first time.
    if (await faceIsThere(faceUrl)) return
    const id = await ownId()
    // Only her own photo: the folder is her id, and the upload policy refuses any other.
    if (!id || !photoPath.startsWith(`${id}/`)) return
    try {
      const response = await fetch(photoUrl, { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) return
      const face = await resizeToFace(await response.blob())
      if (face) await storeAvatarFace(photoPath, face)
    } catch {
      // Offline, a refused canvas, a half-loaded picture: next start tries again.
    }
  }

  /** Our server keeps the cover of a picked suggestion once (Edge Function `books`); its path, or null. */
  async function keepCover(source: string): Promise<string | null> {
    const { data } = await within(
      client.functions.invoke<{ cover?: unknown }>('books', { body: { store: source } }),
      COVER_STORE_WAIT_MS,
      { data: null },
    )
    const path = data?.cover
    return typeof path === 'string' && BOOK_COVER_PATH.test(path) ? path : null
  }

  /** Our server keeps the poster of a picked suggestion once (Edge Function `screens`); its path, or null. */
  async function keepPoster(source: string): Promise<string | null> {
    const { data } = await within(
      client.functions.invoke<{ poster?: unknown }>('screens', { body: { store: source } }),
      COVER_STORE_WAIT_MS,
      { data: null },
    )
    const path = data?.poster
    return typeof path === 'string' && SCREEN_POSTER_PATH.test(path) ? path : null
  }

  /**
   * Replaces her Serien & Filme (`set_screens`): each picked suggestion's poster is kept by our server first, and
   * the list goes in as TMDB entries and typed titles. Resolves to the list as the database now holds it, with the
   * posters' URLs, so a save shows what was stored (null when it cannot be read; the save itself went through).
   */
  async function writeScreens(items: ScreenInput[]): Promise<{ error: string | null; field: ProfileField | null; screens: Screen[] | null }> {
    const rows = items.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title !== '')
    const cleaned = await Promise.all(
      rows.map(async (s) => {
        const poster = s.posterSource ? await keepPoster(s.posterSource) : null
        return {
          title: s.title,
          kind: s.tmdbId ? (s.kind ?? null) : null,
          tmdb_id: s.kind ? (s.tmdbId ?? null) : null,
          year: s.year ?? null,
          ...(poster ? { poster } : {}),
        }
      }),
    )
    const { error } = await client.rpc('set_screens', { p_items: cleaned })
    if (error) return { ...refused(error.message), screens: null }
    return { ...saved(), screens: await readScreens() }
  }

  /** Replaces her Auto-Buy-Autor:innen (blank names are the places left empty); the database refuses a twice-named one. */
  async function writeAutobuy(items: AutobuyAuthorInput[]): Promise<{ error: string | null; field: ProfileField | null }> {
    const cleaned = items
      .map((a) => ({ name: a.name.trim(), ol_key: a.olKey?.trim() || null, top_work: a.topWork?.trim() || null }))
      .filter((a) => a.name !== '')
    const { error } = await client.rpc('set_autobuy_authors', { p_items: cleaned })
    if (error) return refused(error.message)
    return saved()
  }

  /**
   * Replaces the book she recommends (`set_recommended_book`; null removes it): a picked suggestion's cover is kept
   * by our server first, as for her lists. Resolves to the book as the database now holds it, with its cover's URL
   * (null when it cannot be read, or there is none; the save itself went through).
   */
  async function writeRecommend(
    item: RecommendInput | null,
  ): Promise<{ error: string | null; field: ProfileField | null; recommend: RecommendedBook | null }> {
    const title = item?.title.trim() ?? ''
    let payload: Record<string, unknown> | null = null
    if (item && title !== '') {
      const cover = item.coverSource?.trim() ? await keepCover(item.coverSource.trim()) : null
      payload = {
        title,
        author: item.author?.trim() || null,
        isbn: item.isbn || null,
        blurb: item.blurb || null,
        note: item.note?.trim() || null,
        ...(cover ? { cover } : {}),
      }
    }
    const { error } = await client.rpc('set_recommended_book', { p_item: payload })
    if (error) return { ...refused(error.message), recommend: null }
    return { ...saved(), recommend: payload ? await readRecommend() : null }
  }

  /** The book she recommends as the database holds it, its cover as a URL; null when there is none or it cannot be read. */
  async function readRecommend(): Promise<RecommendedBook | null> {
    const id = await ownId()
    if (!id) return null
    const { data, error } = await client
      .from('recommended_books')
      .select('title, author, cover, isbn, blurb, note')
      .eq('profile_id', id)
      .maybeSingle()
    if (error || !data) return null
    return moreFromRow({ recommended_book: data }, (path) => coverPublicUrl(client, path)).recommend
  }

  /** Her Serien & Filme as the database now holds them, each with its poster's URL; null when they cannot be read. */
  async function readScreens(): Promise<Screen[] | null> {
    const id = await ownId()
    if (!id) return null
    const { data, error } = await client
      .from('screens')
      .select('title, kind, tmdb_id, year, poster')
      .eq('profile_id', id)
      .order('position')
    if (error || !data) return null
    return moreFromRow({ screens: data as { title: string; kind: string | null; tmdb_id: number | null; year: number | null; poster: string | null }[] }, (path) =>
      coverPublicUrl(client, path),
    ).screens
  }

  async function writeBooks(kind: BookKind, items: BookInput[]): Promise<SavedBooks> {
    const rows = items
      .map((b) => ({ title: b.title.trim(), author: b.author?.trim() || null, source: b.coverSource?.trim() || null, isbn: b.isbn || null, blurb: b.blurb || null }))
      .filter((b) => b.title !== '')
    const cleaned = await Promise.all(
      rows.map(async ({ source, ...book }) => {
        const cover = source ? await keepCover(source) : null
        return cover ? { ...book, cover } : book
      }),
    )
    const { error } = await client.rpc('set_books', { p_kind: kind, p_items: cleaned })
    if (error) return { ...refused(error.message), books: null }
    return { ...saved(), books: await readBooks(kind) }
  }

  /**
   * One of her lists as the database now holds it, each book with its cover's URL: what a save has to show
   * (a picked cover is only known once our server has kept it, and set_books() lends a book the cover she
   * already has for it). Null when it cannot be read; the save itself went through.
   */
  async function readBooks(kind: BookKind): Promise<Book[] | null> {
    const id = await ownId()
    if (!id) return null
    const { data, error } = await client
      .from('books')
      .select('title, author, cover')
      .eq('profile_id', id)
      .eq('kind', kind)
      .order('position')
    if (error || !data) return null
    return (data as { title: string; author: string | null; cover: string | null }[]).map(({ title, author, cover }) => ({
      title,
      author,
      cover: cover ? coverPublicUrl(client, cover) : null,
    }))
  }

  /** `member_handles()`'s row (none: no links) as the six links. */
  function handlesFromRow(row: Partial<Handles> | null | undefined): Handles {
    return {
      instagram: row?.instagram ?? null,
      goodreads: row?.goodreads ?? null,
      reado: row?.reado ?? null,
      fable: row?.fable ?? null,
      bookie: row?.bookie ?? null,
      tiktok: row?.tiktok ?? null,
    }
  }

  function handlesCall(handles: HandlesInput) {
    return client
      .rpc('set_handles', {
        p_instagram: handles.instagram?.trim() || null,
        p_goodreads: handles.goodreads?.trim() || null,
        p_reado: handles.reado?.trim() || null,
        p_fable: handles.fable?.trim() || null,
        p_bookie: handles.bookie?.trim() || null,
        p_tiktok: handles.tiktok?.trim() || null,
      })
      .single<Handles>()
  }

  async function update(values: Record<string, unknown>): Promise<Saved> {
    const id = await ownId()
    if (!id) return refused('not_signed_in')
    const { error } = await client.from('profiles').update(values).eq('id', id)
    return error ? refused(error.message) : saved()
  }

  return {
    /** Her profile with books, weekend ids, photo URL and where the wizard stands. */
    async getOwnProfile(): Promise<Loaded<OwnProfile>> {
      const id = await ownId()
      if (!id) return failed(translateProfileError('not_signed_in'))
      // The date of birth is outside the table's select grant (members see ages
      // only), so hers comes back through its own function, at the same time;
      // so does whether she is the host (her own account row), who needs no weekend,
      // and whether she hid her profile from members (an admin's switch).
      // Her Instagram and Goodreads/READO are in a table nobody reads directly:
      // member_handles() answers her about herself.
      const [{ data, error }, birthDate, account, handles] = await Promise.all([
        client.from('profiles').select(PROFILE_COLUMNS).eq('id', id).single<ProfileRow>(),
        // A read: GET, like the table's, so it goes through wherever reads do.
        client.rpc('own_birth_date', undefined, { get: true }),
        client
          .from('accounts')
          .select('is_host, hidden')
          .eq('id', id)
          .maybeSingle<{ is_host: boolean; hidden: boolean }>(),
        client
          .rpc('member_handles', { p_id: id }, { get: true })
          .maybeSingle<Handles>(),
      ])
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      if (birthDate.error) return failed(translateProfileError(birthDate.error.message))
      if (account.error) return failed(translateProfileError(account.error.message))
      if (handles.error) return failed(translateProfileError(handles.error.message))

      const coverUrl = (path: string) => coverPublicUrl(client, path)

      const books = [...data.books].sort((a, b) => a.position - b.position)
      const list = (kind: BookKind): Book[] =>
        books
          .filter((b) => b.kind === kind)
          .map(({ title, author, cover }) => ({ title, author, cover: cover ? coverUrl(cover) : null }))

      return loaded({
        id: data.id,
        name: data.name,
        birthDate: (birthDate.data as string | null) ?? null,
        city: data.city,
        lat: data.lat,
        lng: data.lng,
        city2: data.city2,
        lat2: data.lat2,
        lng2: data.lng2,
        genres: data.genres ?? [],
        genreOther: data.genre_other,
        bio: data.bio,
        job: data.job,
        avatarPath: data.avatar_path,
        avatarUrl: data.avatar_path ? avatarPublicUrl(client, data.avatar_path) : null,
        topBooks: list('top'),
        hateBooks: list('hate'),
        more: moreFromRow(
          {
            ...data,
            screens: [...data.screens].sort((a, b) => a.position - b.position),
            autobuy_authors: [...data.autobuy_authors].sort((a, b) => a.position - b.position),
            sub_books: books.filter((b) => b.kind === 'sub'),
            recommended_book: Array.isArray(data.recommended_books) ? (data.recommended_books[0] ?? null) : data.recommended_books,
          },
          coverUrl,
        ),
        handles: handlesFromRow(handles.data),
        weekendIds: data.profile_weekends.map((w) => w.weekend_id),
        weekends: data.profile_weekends
          .flatMap((w) => (w.weekends ? [weekendFrom(w.weekends)] : []))
          .sort(byWeekend),
        wizardStep: data.wizard_step,
        completedAt: data.completed_at,
        isComplete: data.completed_at != null,
        isHost: account.data?.is_host === true,
        isHidden: account.data?.hidden === true,
      })
    },

    /** The active weekends, newest first: the map's filter chips, the titles of her own. */
    async listActiveWeekends(): Promise<Loaded<Weekend[]>> {
      const { data, error } = await client
        .from('weekends')
        .select('id, title, volume, starts_on, ends_on, location')
        .eq('is_active', true)
        .order('starts_on', { ascending: false })
      if (error) return failed(translateProfileError(error.message))
      return loaded(data.map(weekendFrom))
    },

    /**
     * Step "about": name, date of birth (ISO `YYYY-MM-DD`), the picked city and, when the form has the field,
     * her Beruf (left out: it stays as it is; '' removes it). The database stores a
     * pin jittered ~2 km around `city`; passing back the stored place (from
     * `getOwnProfile`) unchanged keeps the pin where it is.
     */
    saveAboutYou({ name, birthDate, city, city2, job }: { name: string; birthDate: string; city: Place; city2?: Place | null; job?: string | null }) {
      return update({
        name,
        birth_date: birthDate,
        city: city.name,
        lat: city.lat,
        lng: city.lng,
        // Left out means "as it is": a write from before the second place must not clear it.
        ...(city2 === undefined ? {} : { city2: city2?.name ?? null, lat2: city2?.lat ?? null, lng2: city2?.lng ?? null }),
        ...(job === undefined ? {} : { job: job?.trim() || null }),
      })
    },

    /** Just the name (profile tab). */
    setName(name: string) {
      return update({ name })
    },

    /**
     * One to three distinct genre keys, and her own wording when `andere` is
     * among them (dropped otherwise). The database refuses none, four, repeats
     * and unknown keys; the sentence comes back as for any other write.
     */
    setGenres(genres: Genre[], other?: string | null) {
      return update({ genres, genre_other: genres.includes('andere') ? (other ?? null) : null })
    },

    /** The bio; blank or null removes it. */
    setBio(bio: string | null) {
      return update({ bio })
    },

    /** Her Beruf (trimmed by the database, at most `JOB_MAX`); blank or null removes it. */
    setJob(job: string | null) {
      return update({ job })
    },

    /**
     * "Mehr über dich", the public part (SuB-Leichen go through `setBooks('sub')`):
     * empty lists and blanks are "not given"; her own word only with `andere`.
     */
    async setMore(more: MoreFields & { autobuyAuthors?: AutobuyAuthorInput[] }): Promise<Saved> {
      const fields = await update(moreColumns(more))
      if (fields.error) return fields
      const { error, field } = await writeScreens(more.screens)
      if (error) return { error, field }
      return more.autobuyAuthors ? writeAutobuy(more.autobuyAuthors) : saved()
    },

    /** The book she would recommend to everyone, with her sentence; null removes it. */
    setRecommended(item: RecommendInput | null) {
      return writeRecommend(item)
    },

    /**
     * Her six external links (a name or @name or a pasted profile link for every platform but Goodreads, which
     * takes the link to her profile), seen only by members she is connected with. All blank removes them.
     * Resolves to what was stored (each name normalised).
     */
    async setHandles(handles: HandlesInput): Promise<Loaded<Handles>> {
      const { data, error } = await handlesCall(handles)
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      return loaded(handlesFromRow(data))
    },

    /**
     * The whole step "Mehr über dich" in one go, as the wizard and Profil
     * bearbeiten send it: the public fields, the SuB-Leichen, the handles. Each
     * part replaces what it touches, so sending it again is harmless; the first
     * refusal stops it, with its sentence and field.
     */
    async saveMore(input: MoreInput): Promise<SavedMore> {
      const fields = await update(moreColumns(input))
      if (fields.error) return { ...fields, subBooks: null, screens: null }
      const screens = await writeScreens(input.screens)
      if (screens.error) return { error: screens.error, field: screens.field, subBooks: null, screens: null }
      if (input.autobuyAuthors) {
        const authors = await writeAutobuy(input.autobuyAuthors)
        if (authors.error) return { ...authors, subBooks: null, screens: null }
      }
      let recommend: RecommendedBook | null | undefined
      if (input.recommend !== undefined) {
        const written = await writeRecommend(input.recommend)
        if (written.error) return { error: written.error, field: written.field, subBooks: null, screens: null }
        recommend = written.recommend
      }
      const books = await writeBooks('sub', input.subBooks)
      if (books.error) return { ...books, subBooks: null, screens: null }
      const { error } = await handlesCall(input)
      if (error) return { ...refused(error.message), subBooks: null, screens: null }
      return { ...saved(), subBooks: books.books, screens: screens.screens, ...(recommend === undefined ? {} : { recommend }) }
    },

    /**
     * "Einladungscode einlösen": another weekend's invite code (any case, blanks
     * around it do not matter) makes that weekend hers, for one use of the code.
     * Resolves to the weekend; refused in German when the code is unknown,
     * revoked, expired, used up, has no weekend (an Orga code) or the weekend is
     * already hers. Her weekends are never set any other way by her.
     */
    async redeemInvite(code: string): Promise<Loaded<Weekend>> {
      const { data, error } = await client.rpc('redeem_invite', { p_code: code })
      if (error) return failed(translateProfileError(error.message))
      return loaded(weekendFrom(data as WeekendRow))
    },

    /**
     * Replaces one list (up to three, in display order), atomically. Rows with a
     * blank title are the empty fields of the form and are left out; an author
     * left blank is no author.
     */
    setBooks(kind: BookKind, items: BookInput[]): Promise<SavedBooks> {
      return writeBooks(kind, items)
    },

    /**
     * Records that she moved past a step (saved or skipped). The database keeps
     * the furthest one, so passing an earlier step again changes nothing.
     */
    passStep(step: PassableStep) {
      return update({ wizard_step: step })
    },

    /**
     * Uploads the cropped photo (JPEG or WebP, ≤ 2 MB; the screen resizes to
     * ≤ 1024 px first) to a new object `{user_id}/avatar-<unix ms>.jpg` (`newAvatarPath`:
     * the name is the version of the photo), points the profile at it and then deletes
     * the earlier photo and its face. The face of the same crop goes next to the new one
     * (`avatar-<unix ms>-256.jpg`, `avatarFace.ts`): the picture the map, the
     * lists and the Feed draw at 40 px, so no screen fetches the big one for a
     * circle. The big one stays for the viewer.
     */
    async uploadAvatar(photo: Blob): Promise<Loaded<{ path: string; url: string }>> {
      const id = await ownId()
      if (!id) return failed(translateProfileError('not_signed_in'))
      const { data: before } = await client
        .from('profiles')
        .select('avatar_path')
        .eq('id', id)
        .maybeSingle<{ avatar_path: string | null }>()
      const path = newAvatarPath(id)
      const contentType = photo.type || 'image/jpeg'
      const { error: uploadError } = await client.storage
        .from('avatars')
        .upload(path, photo, { upsert: true, contentType, cacheControl: AVATAR_CACHE_CONTROL })
      if (uploadError) return failed(translateProfileError(uploadError.message))

      // Written before the profile points at the photo: a face that fails to arrive
      // is a fallback to the stored picture, never a missing one (a browser without
      // canvas, or a refused second upload, is not worth a failed step).
      const face = await resizeToFace(photo)
      if (face) await storeAvatarFace(path, face)

      const { error } = await client
        .from('profiles')
        .update({ avatar_path: path })
        .eq('id', id)
        .select('id')
        .single<{ id: string }>()
      if (error) {
        // The profile still points at the old photo: the new pair would only linger.
        await client.storage.from('avatars').remove([path, avatarFacePath(path)].filter((p): p is string => !!p))
        return failed(translateProfileError(error.message))
      }
      // Best effort: a photo nobody points at is only a leftover in a public bucket.
      const old = before?.avatar_path
      if (old && old !== path) {
        await client.storage.from('avatars').remove([old, avatarFacePath(old)].filter((p): p is string => !!p))
      }
      return loaded({ path, url: avatarPublicUrl(client, path) })
    },

    /**
     * Gives a photo stored before faces existed its face, once, on her phone
     * (`healAvatarFace` above). Fire and forget: called when her own profile is
     * read, so a member who never touches her photo again still heals it the next
     * time she opens the app (web/AGENTS.md, "Storage images").
     */
    async ensureAvatarFace(photoUrl: string): Promise<void> {
      await healAvatarFace(photoUrl)
    },

    /**
     * Deletes the photo and clears the profile's path, back to the initials.
     * The object goes first: a profile still pointing at a photo is fixed by
     * trying again, a photo nobody points at would linger in a public bucket.
     */
    async removeAvatar(): Promise<Saved> {
      const id = await ownId()
      if (!id) return refused('not_signed_in')
      const { data: row } = await client
        .from('profiles')
        .select('avatar_path')
        .eq('id', id)
        .single<{ avatar_path: string | null }>()
      const paths = [...new Set([row?.avatar_path, avatarFacePath(row?.avatar_path)].filter((p): p is string => !!p))]
      const { error: removeError } = await client.storage.from('avatars').remove(paths)
      if (removeError) return refused(removeError.message)
      return update({ avatar_path: null })
    },

    /**
     * Asks the database to mark the profile complete. Refused with the list of
     * what is missing (and a sentence naming it) until everything required is
     * there. Calling it again on a complete profile is harmless.
     */
    async completeProfile(): Promise<Completion> {
      const { data, error } = await client.rpc('complete_profile')
      if (error) {
        return {
          completedAt: null,
          error: translateProfileError(error.message),
          missing: parseMissing(error.message),
        }
      }
      return { completedAt: data as string, error: null, missing: [] }
    },
  }
}

export type Profile = ReturnType<typeof createProfile>
