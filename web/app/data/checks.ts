import {
  BIO_MAX,
  BOOK_AUTHOR_MAX,
  BOOK_TITLE_MAX,
  BOOKS_PER_LIST,
  birthYearRange,
  explainProfileError,
  GENRE_OTHER_MAX,
  GENRES,
  GENRES_MAX,
  NAME_MAX,
  NAME_MIN,
  type BookInput,
  type Genre,
  type ProfileField,
} from './profile'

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
  { name, birthYear }: { name: string; birthYear: number | null },
  today: Date = new Date(),
): Problems {
  const problems: Problems = {}
  const trimmed = name.trim()
  if (trimmed && (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX)) {
    problems.name = sentence('profiles_name_len')
  }
  if (birthYear != null) {
    const { earliest, latest } = birthYearRange(today)
    if (!Number.isInteger(birthYear) || birthYear < earliest || birthYear > latest) {
      problems.birthYear = sentence('birth_year_out_of_range')
    }
  }
  return problems
}

export function checkGenres(genres: readonly string[], other: string | null): Problems {
  const problems: Problems = {}
  if (genres.some((key) => !(GENRES as readonly string[]).includes(key))) {
    problems.genres = sentence('profiles_genres_known')
  } else if (new Set(genres).size !== genres.length) {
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
