import {
  BIO_MAX,
  BOOK_AUTHOR_MAX,
  BOOK_TITLE_MAX,
  BOOKS_MAX,
  birthDateInRange,
  explainProfileError,
  GENRE_OTHER_MAX,
  NAME_MAX,
  NAME_MIN,
  type BookInput,
  type Genre,
  type ProfileField,
} from './profile'
import type { MoreValues, ScreenRow } from './draft'
import { authorNameKey, AUTOBUY_MAX, AUTOBUY_NAME_MAX, AUTOBUY_TOP_WORK_MAX, parseSubCount, PET_NONE } from './more'
import {
  goodreadsProblem,
  JOB_MAX,
  normaliseBookie,
  normaliseFable,
  normaliseInstagram,
  normaliseReado,
  normaliseTiktok,
  DREAM_CITY_MAX,
  OTHER_MAX,
  parseEmojis,
  RECOMMEND_NOTE_MAX,
  RECOMMEND_TITLE_MAX,
  SCREEN_TITLE_MAX,
  SCREENS_MAX,
} from './more'

/**
 * The database's rules, checked on the device before anything is sent, so a
 * step can say what is wrong the moment she taps "Weiter" and move on at once
 * when nothing is (the wizard does not wait for the network). The database
 * still enforces every one of them; the sentences are its own (`RULES` in
 * `profile.ts`), so a refusal reads the same whichever side caught it.
 *
 * What is merely *missing* (an empty name in the wizard, no weekend) is the
 * screens' to say, in their own copy: whether a field may be empty depends on
 * the mode (edit mode leaves emptying a required field to the database).
 */

/** Sentences by field; empty when everything holds. */
export type Problems = Partial<Record<ProfileField, string>>

const sentence = (key: string) => explainProfileError(key).sentence

export function checkAbout(
  { name, birthDate, job }: { name: string; birthDate: string | null; job?: string | null },
  today: Date = new Date(),
): Problems {
  const problems: Problems = {}
  const trimmed = name.trim()
  if (trimmed && (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX)) {
    problems.name = sentence('profiles_name_len')
  }
  if (birthDate != null && birthDate !== '' && !birthDateInRange(birthDate, today)) {
    problems.birthDate = sentence('birth_date_out_of_range')
  }
  if (job != null && job.trim().length > JOB_MAX) problems.job = sentence('job_too_long')
  return problems
}

export function checkGenres(genres: readonly string[], other: string | null): Problems {
  const problems: Problems = {}
  // Whether a key is offered is the database's to say: the Orga's lists may have changed since.
  if (new Set(genres).size !== genres.length) {
    problems.genres = sentence('profiles_genres_distinct')
  }
  if ((genres as readonly Genre[]).includes('andere')) {
    const own = other?.trim() ?? ''
    if (!own) problems.genreOther = sentence('profiles_genre_other_required')
    else if (own.length > GENRE_OTHER_MAX) problems.genreOther = sentence('profiles_genre_other_len')
  }
  return problems
}

/** One list of books as the form holds it: rows without a title are its empty fields. */
export function checkBooks(items: readonly BookInput[]): Problems {
  const filled = items.filter((b) => b.title.trim() !== '')
  if (filled.length > BOOKS_MAX) return { books: sentence('books_too_many') }
  if (filled.some((b) => b.title.trim().length > BOOK_TITLE_MAX)) {
    return { books: sentence('books_title_len') }
  }
  if (filled.some((b) => (b.author?.trim().length ?? 0) > BOOK_AUTHOR_MAX)) {
    return { books: sentence('books_author_len') }
  }
  return {}
}

export function checkBio(bio: string | null): Problems {
  return (bio?.trim().length ?? 0) > BIO_MAX ? { bio: sentence('profiles_bio_len') } : {}
}

/**
 * Her Serien & Filme: none to ten (no minimum), each title at most 120 characters, none twice (the same TMDB
 * entry, or the same title). The database says the same.
 */
export function checkScreens(rows: readonly ScreenRow[]): Problems {
  const filled = rows.filter((r) => r.title.trim() !== '')
  const key = (r: ScreenRow) => (r.tmdbId ? `${r.kind}:${r.tmdbId}` : '')
  const titles = filled.map((r) => r.title.trim().toLowerCase())
  const keys = filled.map(key).filter((k) => k !== '')
  if (filled.length > SCREENS_MAX) return { screens: sentence('screens_too_many') }
  if (filled.some((r) => r.title.trim().length > SCREEN_TITLE_MAX)) return { screens: sentence('screens_title_len') }
  if (new Set(titles).size !== titles.length || new Set(keys).size !== keys.length) return { screens: sentence('screens_duplicate') }
  return {}
}

/**
/**
 * Auto-Buy-Autor:innen: up to ten names of at most 120 characters, none twice (the same name in any word order is
 * the same author), in the database's sentences. Places without a name are left out when the list is saved.
 */
export function checkAuthors(rows: readonly { name: string; olKey?: string | null; topWork?: string | null }[]): Problems {
  const named = rows.filter((r) => r.name.trim() !== '')
  if (named.length > AUTOBUY_MAX) return { autobuyAuthors: sentence('autobuy_too_many') }
  if (named.some((r) => r.name.trim().length > AUTOBUY_NAME_MAX)) return { autobuyAuthors: sentence('autobuy_name_len') }
  if (named.some((r) => (r.topWork?.trim().length ?? 0) > AUTOBUY_TOP_WORK_MAX)) return { autobuyAuthors: sentence('autobuy_top_work_len') }
  const keys = named.map((r) => authorNameKey(r.name)).filter(Boolean)
  const olKeys = named.flatMap((r) => (r.olKey ? [r.olKey] : []))
  if (new Set(keys).size !== keys.length || new Set(olKeys).size !== olKeys.length) {
    return { autobuyAuthors: sentence('autobuy_duplicate') }
  }
  return {}
}

/**
 * "Mehr über dich" as its form holds it. Every field may stay empty; what is
 * filled in must hold the database's rules (the same sentences).
 */
export function checkMore(v: MoreValues): Problems {
  const problems: Problems = {}
  Object.assign(problems, checkScreens(v.screens))
  Object.assign(problems, checkBooks(v.subBooks))
  if (new Set(v.drinks).size !== v.drinks.length) problems.drinks = sentence('profiles_drinks_distinct')
  if (v.drinks.includes('andere')) {
    const own = v.drinkOther.trim()
    if (!own) problems.drinkOther = sentence('profiles_drink_other_required')
    else if (own.length > OTHER_MAX) problems.drinkOther = sentence('profiles_drink_other_len')
  }
  if (parseEmojis(v.emojis).problem) problems.emojis = sentence('profiles_emojis_valid')
  if (new Set(v.hobbies).size !== v.hobbies.length) problems.hobbies = sentence('profiles_hobbies_distinct')
  if (v.hobbies.includes('andere')) {
    const own = v.hobbyOther.trim()
    if (!own) problems.hobbyOther = sentence('profiles_hobby_other_required')
    else if (own.length > OTHER_MAX) problems.hobbyOther = sentence('profiles_hobby_other_len')
  }
  const formats = v.readingFormats ?? []
  const pets = v.pets ?? []
  if (new Set(formats).size !== formats.length) problems.readingFormats = sentence('profiles_reading_formats_valid')
  if (new Set(pets).size !== pets.length) problems.pets = sentence('profiles_pets_valid')
  else if (pets.includes(PET_NONE) && pets.length > 1) problems.pets = sentence('profiles_pets_none_alone')
  Object.assign(problems, checkAuthors(v.autobuyAuthors ?? []))
  if ((v.dreamCity?.trim().length ?? 0) > DREAM_CITY_MAX) problems.dreamCity = sentence('dream_city_too_long')
  if (v.recommend && v.recommend.title.trim()) {
    if (v.recommend.title.trim().length > RECOMMEND_TITLE_MAX) problems.recommend = sentence('recommended_books_title_len')
    else if (v.recommend.author.trim().length > RECOMMEND_TITLE_MAX) problems.recommend = sentence('recommended_books_author_len')
    else if (v.recommend.note.trim().length > RECOMMEND_NOTE_MAX) problems.recommend = sentence('recommended_books_note_len')
  }
  if (parseSubCount(v.subCount).problem) problems.subCount = sentence('profiles_sub_count_range')
  if (normaliseInstagram(v.instagram) === null) problems.instagram = sentence('instagram_invalid')
  const goodreads = goodreadsProblem(v.goodreads)
  if (goodreads) problems.goodreads = sentence(goodreads)
  if (normaliseReado(v.reado) === null) problems.reado = sentence('reado_invalid')
  if (normaliseTiktok(v.tiktok) === null) problems.tiktok = sentence('tiktok_invalid')
  if (normaliseFable(v.fable) === null) problems.fable = sentence('fable_invalid')
  if (normaliseBookie(v.bookie) === null) problems.bookie = sentence('bookie_invalid')
  return problems
}
