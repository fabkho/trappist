import {
  BOOKS_MAX,
  TOP_BOOKS_MIN,
  parseIsoDate,
  WIZARD_STEPS,
  type Book,
  type BookInput,
  type Genre,
  type AutobuyAuthorInput,
  type HandlesInput,
  type MoreInput,
  type OwnProfile,
  type RecommendInput,
  type ScreenInput,
  type PassableStep,
  type Place,
} from './profile'
import {
  normaliseBookie,
  normaliseFable,
  normaliseInstagram,
  normaliseReado,
  normaliseTiktok,
  parseEmojis,
  type Drink,
  type Handles,
  type Hobby,
  type MoreAboutMe,
  type ReadingLanguage,
  type RecommendedBook,
  type Screen,
  type ScreenKind,
} from './more'
import { parseSubCount, subRangeOf, type AutobuyAuthor, type Pet, type ReadingFormat, type SubRange } from './more'
import type { KeyValueStorage } from './saveQueue'

/**
 * The wizard's answers as she gives them, kept on the device (localStorage,
 * per member) until the database has confirmed them. An iOS home-screen app
 * is killed whenever the phone needs the memory; with the draft nothing she
 * typed is lost to that, or to a reload, or to a write still waiting for a
 * connection.
 *
 * One section per step, holding the step's form as is. A section leaves the
 * draft once the write it was sent with is confirmed and she has not changed
 * it since (`rev`); until then it wins over the stored profile, both for what
 * the form shows and for where the wizard resumes (`mergedFacts`).
 */

/**
 * `birthDate`: ISO `YYYY-MM-DD` as the date field gives it, '' while empty. `job` (Beruf, '' for none): a form
 * that has no field for it leaves it out and the write leaves her Beruf alone.
 */
export type AboutValues = { name: string; birthDate: string; city: Place | null; city2?: Place | null; job?: string }
/** Her weekends are not in it: they come from invite codes and the Orga, never from this form. */
export type WeekendsGenreValues = { genres: Genre[]; genreOther: string }
/** One field pair of a book list; `coverSource` is the picked suggestion's cover (`BookInput.coverSource`), kept until the list is saved. */
export type BookRow = { title: string; author: string; coverSource?: string | null; isbn?: string | null; blurb?: string | null }
/**
 * One place of the Serien & Filme list as the form holds it: a TMDB entry she picked (`kind`, `tmdbId`, `year`,
 * `posterSource`: the poster's TMDB path, kept until the list is saved) or a title as typed (those three null).
 * `cover` is the public URL of our stored poster, for a row that comes from the profile.
 */
export type ScreenRow = {
  title: string
  kind: ScreenKind | null
  tmdbId: number | null
  year: number | null
  cover: string | null
  posterSource?: string | null
}

/**
 * The book she recommends as its form holds it: a `BookRow` (a picked suggestion's cover as `coverSource`, its ISBN
 * and Klappentext) and her sentence as typed. `cover` is the public URL of the stored cover, for a book that comes
 * from the profile (only to draw it).
 */
export type RecommendRow = BookRow & { note: string; cover?: string | null }

/**
 * "Mehr über dich" as its form holds it: the Serien & Filme, the SuB-Leichen rows,
 * the emojis as she typed them (checked on "Weiter"), the handles as typed.
 */
export type MoreValues = {
  screens: ScreenRow[]
  subBooks: BookRow[]
  readingLanguage: ReadingLanguage | null
  drinks: Drink[]
  drinkOther: string
  emojis: string
  hobbies: Hobby[]
  hobbyOther: string
  readingFormats: ReadingFormat[]
  pets: Pet[]
  subRange: SubRange | null
  /** The exact SuB number as typed (blank: none); checked on „Weiter“. */
  subCount: string
  /** Auto-Buy-Autor:innen: the places of the list, a place without a name is one left empty. */
  autobuyAuthors: AuthorRow[]
  /** The city she would like to live in as typed. A draft kept from before the field has none: the stored one stays. */
  dreamCity?: string
  /** The book she recommends, null for none. A draft kept from before the field has none: the stored one stays. */
  recommend?: RecommendRow | null
  instagram: string
  /** Her Goodreads link (a legacy name stays as it was). */
  goodreads: string
  /** Her READO / TikTok names and Fable / Bookie links, as typed. A draft kept from before them has none. */
  reado?: string
  tiktok?: string
  fable?: string
  bookie?: string
}

/** One place of the Auto-Buy-Autor:innen list as the form holds it (`olKey`, `topWork`: from the search; null for a typed name). */
export type AuthorRow = AutobuyAuthor

export type DraftValues = {
  about: AboutValues
  'weekends-genre': WeekendsGenreValues
  top: BookRow[]
  hate: BookRow[]
  bio: string
  more: MoreValues
}
export type DraftStep = keyof DraftValues
export const DRAFT_STEPS: readonly DraftStep[] = ['about', 'weekends-genre', 'top', 'hate', 'bio', 'more']

export type DraftSection<S extends DraftStep = DraftStep> = {
  values: DraftValues[S]
  /** Which of her changes this is; a confirmed write only clears the section it was made from. */
  rev: number
}

export type Draft = {
  v: 1
  sections: { [S in DraftStep]?: DraftSection<S> }
  /** The furthest step she has moved past here, confirmed by the database or not. */
  passed: PassableStep | null
  /** The last revision handed out, across sections, so none is ever reused. */
  seq: number
}

export const emptyDraft = (): Draft => ({ v: 1, sections: {}, passed: null, seq: 0 })

/** A plain copy: what the forms hand over may be reactive, which `structuredClone` refuses. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

export const draftKey = (userId: string) => `trappist.wizardDraft.${userId}`

export function readDraft(storage: KeyValueStorage | null | undefined, key: string): Draft {
  if (!storage) return emptyDraft()
  try {
    const raw = storage.getItem(key)
    if (!raw) return emptyDraft()
    const parsed = JSON.parse(raw) as Draft
    if (parsed?.v !== 1 || typeof parsed.sections !== 'object' || !parsed.sections) return emptyDraft()
    return {
      v: 1,
      sections: parsed.sections,
      passed: parsed.passed ?? null,
      seq: Number(parsed.seq) || 0,
    }
  } catch {
    return emptyDraft()
  }
}

export function writeDraft(storage: KeyValueStorage | null | undefined, key: string, draft: Draft) {
  if (!storage) return
  try {
    // Kept while it has handed out revisions: a write still queued must never
    // meet a reused one.
    if (Object.keys(draft.sections).length === 0 && !draft.passed && !draft.seq) {
      storage.removeItem(key)
    }
    else storage.setItem(key, JSON.stringify(draft))
  } catch {
    // Storage full or off (private mode): the draft lives on in memory.
  }
}

/** The later of two steps in the wizard's order. */
export function furthest(a: PassableStep | null, b: PassableStep | null): PassableStep | null {
  if (!a) return b
  if (!b) return a
  return WIZARD_STEPS.indexOf(a) >= WIZARD_STEPS.indexOf(b) ? a : b
}

/**
 * A list as its form holds it: one row per book, up to `BOOKS_MAX`, and empty rows after them up to
 * `places` (the Lieblingsbücher keep three places open; the other lists grow with her).
 */
export const rowsFrom = (books: Book[], places = 0): BookRow[] =>
  Array.from({ length: Math.min(BOOKS_MAX, Math.max(books.length, places)) }, (_, index) => ({
    title: books[index]?.title ?? '',
    author: books[index]?.author ?? '',
  }))

/** A step's form filled from the stored profile (or empty without one). */
export function storedValues<S extends DraftStep>(step: S, p: OwnProfile | null): DraftValues[S] {
  const values: { [K in DraftStep]: () => DraftValues[K] } = {
    about: () => ({
      name: p?.name ?? '',
      birthDate: p?.birthDate ?? '',
      job: p?.job ?? '',
      // The stored place goes back unchanged so the pin stays where the
      // database put it; a newly picked city is jittered afresh.
      city:
        p?.city && p.lat != null && p.lng != null ? { name: p.city, lat: p.lat, lng: p.lng } : null,
      // The second place the same way (absent means "she has none").
      city2:
        p?.city2 && p.lat2 != null && p.lng2 != null ? { name: p.city2, lat: p.lat2, lng: p.lng2 } : null,
    }),
    'weekends-genre': () => ({
      genres: [...(p?.genres ?? [])],
      genreOther: p?.genreOther ?? '',
    }),
    top: () => rowsFrom(p?.topBooks ?? [], TOP_BOOKS_MIN),
    hate: () => rowsFrom(p?.hateBooks ?? []),
    bio: () => p?.bio ?? '',
    more: () => ({
      screens: (p?.more.screens ?? []).map(screenRowOf),
      subBooks: rowsFrom(p?.more.subBooks ?? []),
      readingLanguage: p?.more.readingLanguage ?? null,
      drinks: [...(p?.more.drinks ?? [])],
      drinkOther: p?.more.drinkOther ?? '',
      emojis: (p?.more.emojis ?? []).join(' '),
      hobbies: [...(p?.more.hobbies ?? [])],
      hobbyOther: p?.more.hobbyOther ?? '',
      readingFormats: [...(p?.more.readingFormats ?? [])],
      pets: [...(p?.more.pets ?? [])],
      subRange: p?.more.subRange ?? null,
      subCount: p?.more.subCount != null ? String(p.more.subCount) : '',
      autobuyAuthors: (p?.more.autobuyAuthors ?? []).map((a) => ({ ...a })),
      dreamCity: p?.more.dreamCity ?? '',
      recommend: p?.more.recommend ? recommendRowOf(p.more.recommend) : null,
      instagram: p?.handles.instagram ?? '',
      goodreads: p?.handles.goodreads ?? '',
      reado: p?.handles.reado ?? '',
      tiktok: p?.handles.tiktok ?? '',
      fable: p?.handles.fable ?? '',
      bookie: p?.handles.bookie ?? '',
    }),
  }
  return values[step]()
}

/** What a step's form shows: her draft where there is one, else what is stored. */
export function formValues<S extends DraftStep>(
  step: S,
  p: OwnProfile | null,
  draft: Draft,
): DraftValues[S] {
  const section = draft.sections[step] as DraftSection<S> | undefined
  if (!section) return storedValues(step, p)
  const values = clone(section.values)
  // A draft kept from before the TMDB search holds the titles as plain text.
  if (step === 'more') {
    const more = values as MoreValues
    more.screens = screenRowsFrom((values as { screens?: unknown }).screens)
    // A draft kept from before Lese-Format, Haustiere and SuB-Höhe has none of them.
    more.readingFormats ??= []
    more.pets ??= []
    more.subRange ??= null
    more.subCount ??= ''
    more.autobuyAuthors ??= []
    // …nor has one from before the dream city and the recommended book: what is stored stays.
    const stored = storedValues('more', p)
    more.dreamCity ??= stored.dreamCity
    if (more.recommend === undefined) more.recommend = stored.recommend
  }
  return values
}

/** The stored recommended book as the form's row. */
export const recommendRowOf = (r: RecommendedBook): RecommendRow => ({
  title: r.title,
  author: r.author ?? '',
  isbn: r.isbn,
  blurb: r.blurb,
  note: r.note ?? '',
  cover: r.cover,
})

/** A stored screen as the form's row. */
export const screenRowOf = (s: Screen): ScreenRow => ({ title: s.title, kind: s.kind, tmdbId: s.tmdbId, year: s.year, cover: s.cover })

/** The rows of a draft's `screens`, whichever shape it was written in (a title as text, or a row). */
export function screenRowsFrom(value: unknown): ScreenRow[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): ScreenRow[] => {
    if (typeof item === 'string') return item.trim() ? [{ title: item, kind: null, tmdbId: null, year: null, cover: null }] : []
    const row = item as Partial<ScreenRow> | null
    if (typeof row?.title !== 'string' || !row.title.trim()) return []
    return [{ title: row.title, kind: row.kind ?? null, tmdbId: row.tmdbId ?? null, year: row.year ?? null, cover: row.cover ?? null, posterSource: row.posterSource ?? null }]
  })
}

/** The rows as the write takes them: non-empty titles, a picked poster's TMDB path where there is one. */
export const screenInputs = (rows: readonly ScreenRow[]): ScreenInput[] =>
  rows
    .map((r) => ({ ...r, title: r.title.trim() }))
    .filter((r) => r.title !== '')
    .map((r) => ({
      title: r.title,
      kind: r.kind,
      tmdbId: r.tmdbId,
      year: r.year,
      ...(r.posterSource ? { posterSource: r.posterSource } : {}),
    }))

export const booksFrom = (rows: readonly BookRow[]): Book[] =>
  rows
    .map((row) => ({ title: row.title.trim(), author: row.author.trim() || null }))
    .filter((book) => book.title !== '')

/** The object URL of a picked suggestion's cover that is already loaded, or null (`BookSearch.coverNow`). */
export type PickedCover = (source: string) => string | null

/**
 * A list as the profile shows it before the database has it: the non-empty rows, each with the cover of the
 * suggestion she just picked (when `picked` has it loaded), else the cover she already keeps for that title and
 * author in any of her lists (`kept`), else none (the cloth). The database's answer replaces it once saved.
 */
export function booksShown(
  rows: readonly { title: string; author?: string | null; coverSource?: string | null }[],
  kept: readonly Book[],
  picked?: PickedCover,
): Book[] {
  return rows
    .map((row) => ({ title: row.title.trim(), author: row.author?.trim() || null, source: row.coverSource ?? null }))
    .filter((row) => row.title !== '')
    .map(({ source, ...book }) => {
      const cover =
        (source ? picked?.(source) : null) ??
        kept.find((k) => k.cover && k.title === book.title && (k.author ?? null) === book.author)?.cover ??
        null
      return cover ? { ...book, cover } : book
    })
}

export const bookInputs = (rows: readonly BookRow[]): BookInput[] =>
  rows.map((row) => ({
    title: row.title,
    author: row.author,
    ...(row.coverSource ? { coverSource: row.coverSource } : {}),
    ...(row.isbn ? { isbn: row.isbn } : {}),
    ...(row.blurb ? { blurb: row.blurb } : {}),
  }))

type Facts = Pick<
  OwnProfile,
  | 'name'
  | 'birthDate'
  | 'city'
  | 'genres'
  | 'genreOther'
  | 'topBooks'
  | 'wizardStep'
  | 'completedAt'
  | 'isHost'
>

/**
 * The stored profile with her draft laid over it, as much as `resumeStep`
 * needs: the draft wins for every section it holds, and the furthest step is
 * the later of the database's and the device's.
 */
export function mergedFacts(p: OwnProfile, draft: Draft): Facts {
  const facts: Facts = {
    name: p.name,
    birthDate: p.birthDate,
    city: p.city,
    genres: p.genres,
    genreOther: p.genreOther,
    topBooks: p.topBooks,
    wizardStep: furthest(p.wizardStep, draft.passed),
    completedAt: p.completedAt,
    isHost: p.isHost,
  }
  const { about, top } = draft.sections
  const weekendsGenre = draft.sections['weekends-genre']
  if (about) {
    // A draft kept from before the full date (it held a year) has none.
    const date = (about.values.birthDate ?? '').trim()
    facts.name = about.values.name.trim() || null
    facts.birthDate = parseIsoDate(date) ? date : null
    facts.city = about.values.city?.name ?? null
  }
  if (weekendsGenre) {
    facts.genres = weekendsGenre.values.genres
    facts.genreOther = weekendsGenre.values.genreOther.trim() || null
  }
  if (top) facts.topBooks = booksFrom(top.values)
  return facts
}

/** She changed a step's form: the section takes the values, one revision on. */
export function editSection<S extends DraftStep>(
  draft: Draft,
  step: S,
  values: DraftValues[S],
): number {
  const rev = (draft.seq ?? 0) + 1
  draft.seq = rev
  ;(draft.sections as Record<DraftStep, DraftSection>)[step] = {
    values: clone(values),
    rev,
  } as DraftSection
  return rev
}

/**
 * The write made from revision `rev` of `step` is confirmed: the section goes,
 * unless she has changed it since (then the newer answers still wait).
 */
export function confirmSection(draft: Draft, step: DraftStep, rev: number): boolean {
  if (draft.sections[step]?.rev !== rev) return false
  delete draft.sections[step]
  return true
}

// ----------------------------------------------------------- Mehr über dich

/** The Goodreads, READO, TikTok, Fable and Bookie parts of the form as written (the database normalises them). */
function handlesFromForm(v: MoreValues): Pick<HandlesInput, 'goodreads' | 'reado' | 'tiktok' | 'fable' | 'bookie'> {
  return {
    goodreads: v.goodreads.trim() || null,
    reado: (v.reado ?? '').trim() || null,
    tiktok: (v.tiktok ?? '').trim() || null,
    fable: (v.fable ?? '').trim() || null,
    bookie: (v.bookie ?? '').trim() || null,
  }
}

/**
 * The SuB-Höhe as it is written: the exact number when she gave one, and the range that number falls in (the
 * database holds the two together); without a number, the chip she picked. A number that is no number is none
 * here (`checkMore` has said so before anything is sent).
 */
export function subHeight(v: Partial<Pick<MoreValues, 'subRange' | 'subCount'>>): Pick<MoreInput, 'subRange' | 'subCount'> {
  const { count } = parseSubCount(v.subCount)
  return count === null ? { subRange: v.subRange ?? null, subCount: null } : { subRange: subRangeOf(count), subCount: count }
}

/** The places of the list as the write takes them: the ones with a name, trimmed. */
export const authorInputs = (rows: readonly AuthorRow[]): AutobuyAuthorInput[] =>
  rows
    .map((a) => ({ name: a.name.trim(), olKey: a.olKey, topWork: a.topWork }))
    .filter((a) => a.name !== '')

/** The recommended book as the write takes it: null for none (no title), the book and her trimmed sentence else. */
export function recommendInput(row: RecommendRow | null | undefined): RecommendInput | null {
  if (!row || row.title.trim() === '') return null
  return {
    title: row.title.trim(),
    author: row.author.trim() || null,
    ...(row.coverSource ? { coverSource: row.coverSource } : {}),
    ...(row.isbn ? { isbn: row.isbn } : {}),
    ...(row.blurb ? { blurb: row.blurb } : {}),
    note: row.note.trim() || null,
  }
}

/** The step's form as the write it becomes (`createProfile().saveMore`). */
export function moreInput(v: MoreValues): MoreInput {
  return {
    screens: screenInputs(v.screens),
    subBooks: bookInputs(v.subBooks),
    readingLanguage: v.readingLanguage,
    drinks: [...v.drinks],
    drinkOther: v.drinks.includes('andere') ? v.drinkOther.trim() || null : null,
    emojis: parseEmojis(v.emojis).emojis,
    hobbies: [...v.hobbies],
    hobbyOther: v.hobbies.includes('andere') ? v.hobbyOther.trim() || null : null,
    ...subHeight(v),
    // A form value from before these fields (a write still waiting in the queue) has none of them.
    readingFormats: [...(v.readingFormats ?? [])],
    pets: [...(v.pets ?? [])],
    // Left out of a form from before the field: the stored list stays as it is.
    ...(v.autobuyAuthors ? { autobuyAuthors: authorInputs(v.autobuyAuthors) } : {}),
    ...(v.dreamCity === undefined ? {} : { dreamCity: v.dreamCity.trim() || null }),
    ...(v.recommend === undefined ? {} : { recommend: recommendInput(v.recommend) }),
    instagram: v.instagram.trim() || null,
    ...handlesFromForm(v),
  }
}

/**
 * What the profile shows of the form at once (edit mode), before the database has it. `stored` (what the
 * profile holds so far) lends its covers to books that are still the same; `picked` gives a book or a screen
 * just picked from the suggestions the cover or poster she saw there (`pickedPoster`, by the poster's TMDB path).
 */
export function moreShown(
  v: MoreValues,
  stored?: MoreAboutMe | null,
  picked?: PickedCover,
  pickedPoster?: PickedCover,
): { more: MoreAboutMe; handles: Handles } {
  const input = moreInput(v)
  return {
    more: {
      screens: screensShown(v.screens, pickedPoster),
      subBooks: booksShown(v.subBooks, stored?.subBooks ?? [], picked),
      readingLanguage: input.readingLanguage,
      drinks: input.drinks,
      drinkOther: input.drinkOther,
      emojis: input.emojis,
      hobbies: input.hobbies,
      hobbyOther: input.hobbyOther,
      readingFormats: input.readingFormats,
      pets: input.pets,
      subRange: input.subRange,
      subCount: input.subCount,
      autobuyAuthors: (input.autobuyAuthors ?? v.autobuyAuthors ?? stored?.autobuyAuthors ?? []).map((a) => ({
        name: a.name,
        olKey: a.olKey ?? null,
        topWork: a.topWork ?? null,
      })),
      dreamCity: input.dreamCity === undefined ? (stored?.dreamCity ?? null) : input.dreamCity,
      recommend:
        input.recommend === undefined
          ? (stored?.recommend ?? null)
          : input.recommend
            ? {
                title: input.recommend.title,
                author: input.recommend.author ?? null,
                cover:
                  (input.recommend.coverSource ? picked?.(input.recommend.coverSource) : null) ??
                  v.recommend?.cover ??
                  [stored?.recommend, ...(stored?.subBooks ?? [])].find(
                    (k) => k?.cover && k.title === input.recommend!.title && (k.author ?? null) === (input.recommend!.author ?? null),
                  )?.cover ??
                  null,
                isbn: input.recommend.isbn ?? null,
                blurb: input.recommend.blurb ?? null,
                note: input.recommend.note ?? null,
              }
            : null,
    },
    handles: {
      instagram: normaliseInstagram(input.instagram) || null,
      goodreads: input.goodreads,
      reado: normaliseReado(input.reado) || null,
      tiktok: normaliseTiktok(input.tiktok) || null,
      fable: normaliseFable(input.fable) || null,
      bookie: normaliseBookie(input.bookie) || null,
    },
  }
}

/** The rows as the profile shows them before the database has them: the stored poster, else the picked suggestion's. */
export function screensShown(rows: readonly ScreenRow[], picked?: PickedCover): Screen[] {
  return rows
    .map((r) => ({ ...r, title: r.title.trim() }))
    .filter((r) => r.title !== '')
    .map((r) => ({
      title: r.title,
      kind: r.kind,
      tmdbId: r.tmdbId,
      year: r.year,
      cover: r.cover ?? (r.posterSource ? (picked?.(r.posterSource) ?? null) : null),
    }))
}
