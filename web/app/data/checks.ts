import {
  BIO_MAX,
  BOOK_AUTHOR_MAX,
  BOOK_TITLE_MAX,
  BOOKS_PER_LIST,
  birthDateInRange,
  explainProfileError,
  GENRE_OTHER_MAX,
  GENRES_MAX,
  NAME_MAX,
  NAME_MIN,
  type BookInput,
  type Genre,
  type ProfileField,
} from './profile'
import type { MoreValues } from './draft'
import {
  DRINKS_MAX,
  goodreadsProblem,
  HOBBIES_MAX,
  JOB_MAX,
  isReadoLink,
  normaliseInstagram,
  normaliseReado,
  normaliseStorygraph,
  normaliseTiktok,
  OTHER_MAX,
  parseEmojis,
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
  } else if (genres.length > GENRES_MAX) {
    problems.genres = sentence('profiles_genres_count')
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
  if (filled.length > BOOKS_PER_LIST) return { books: sentence('books_too_many') }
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
 * "Mehr über dich" as its form holds it. Every field may stay empty; what is
 * filled in must hold the database's rules (the same sentences).
 */
export function checkMore(v: MoreValues): Problems {
  const problems: Problems = {}
  const titles = v.screens.map((t) => t.trim()).filter((t) => t !== '')
  if (titles.length > SCREENS_MAX || titles.some((t) => t.length > SCREEN_TITLE_MAX) || new Set(titles).size !== titles.length) {
    problems.screens = sentence('profiles_top_screens_valid')
  }
  Object.assign(problems, checkBooks(v.subBooks))
  if (new Set(v.drinks).size !== v.drinks.length) problems.drinks = sentence('profiles_drinks_distinct')
  else if (v.drinks.length > DRINKS_MAX) problems.drinks = sentence('profiles_drinks_count')
  if (v.drinks.includes('andere')) {
    const own = v.drinkOther.trim()
    if (!own) problems.drinkOther = sentence('profiles_drink_other_required')
    else if (own.length > OTHER_MAX) problems.drinkOther = sentence('profiles_drink_other_len')
  }
  if (parseEmojis(v.emojis).problem) problems.emojis = sentence('profiles_emojis_valid')
  if (new Set(v.hobbies).size !== v.hobbies.length) problems.hobbies = sentence('profiles_hobbies_distinct')
  else if (v.hobbies.length > HOBBIES_MAX) problems.hobbies = sentence('profiles_hobbies_count')
  if (v.hobbies.includes('andere')) {
    const own = v.hobbyOther.trim()
    if (!own) problems.hobbyOther = sentence('profiles_hobby_other_required')
    else if (own.length > OTHER_MAX) problems.hobbyOther = sentence('profiles_hobby_other_len')
  }
  if (normaliseInstagram(v.instagram) === null) problems.instagram = sentence('instagram_invalid')
  // The one box "Goodreads oder READO": a link to reado.app is a READO name, anything else is Goodreads'.
  const box = v.goodreads.trim()
  if (isReadoLink(box)) {
    if (normaliseReado(box) === null) problems.goodreads = sentence('reado_invalid')
  } else {
    const goodreads = goodreadsProblem(box)
    if (goodreads) problems.goodreads = sentence(goodreads)
  }
  if (normaliseReado(v.reado) === null) problems.reado = sentence('reado_invalid')
  if (normaliseStorygraph(v.storygraph) === null) problems.storygraph = sentence('storygraph_invalid')
  if (normaliseTiktok(v.tiktok) === null) problems.tiktok = sentence('tiktok_invalid')
  return problems
}
