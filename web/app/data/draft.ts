import {
  BOOKS_PER_LIST,
  parseIsoDate,
  WIZARD_STEPS,
  type Book,
  type BookInput,
  type Genre,
  type OwnProfile,
  type PassableStep,
  type Place,
} from './profile'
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

/** `birthDate`: ISO `YYYY-MM-DD` as the date field gives it, '' while empty. */
export type AboutValues = { name: string; birthDate: string; city: Place | null }
export type WeekendsGenreValues = { weekendIds: string[]; genres: Genre[]; genreOther: string }
export type BookRow = { title: string; author: string }

export type DraftValues = {
  about: AboutValues
  'weekends-genre': WeekendsGenreValues
  top: BookRow[]
  hate: BookRow[]
  bio: string
}
export type DraftStep = keyof DraftValues
export const DRAFT_STEPS: readonly DraftStep[] = ['about', 'weekends-genre', 'top', 'hate', 'bio']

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

export const rowsFrom = (books: Book[]): BookRow[] =>
  Array.from({ length: BOOKS_PER_LIST }, (_, index) => ({
    title: books[index]?.title ?? '',
    author: books[index]?.author ?? '',
  }))

/** A step's form filled from the stored profile (or empty without one). */
export function storedValues<S extends DraftStep>(step: S, p: OwnProfile | null): DraftValues[S] {
  const values: { [K in DraftStep]: () => DraftValues[K] } = {
    about: () => ({
      name: p?.name ?? '',
      birthDate: p?.birthDate ?? '',
      // The stored place goes back unchanged so the pin stays where the
      // database put it; a newly picked city is jittered afresh.
      city:
        p?.city && p.lat != null && p.lng != null ? { name: p.city, lat: p.lat, lng: p.lng } : null,
    }),
    'weekends-genre': () => ({
      weekendIds: [...(p?.weekendIds ?? [])],
      genres: [...(p?.genres ?? [])],
      genreOther: p?.genreOther ?? '',
    }),
    top: () => rowsFrom(p?.topBooks ?? []),
    hate: () => rowsFrom(p?.hateBooks ?? []),
    bio: () => p?.bio ?? '',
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
  return section ? clone(section.values) : storedValues(step, p)
}

export const booksFrom = (rows: readonly BookRow[]): Book[] =>
  rows
    .map((row) => ({ title: row.title.trim(), author: row.author.trim() || null }))
    .filter((book) => book.title !== '')

export const bookInputs = (rows: readonly BookRow[]): BookInput[] =>
  rows.map((row) => ({ title: row.title, author: row.author }))

type Facts = Pick<
  OwnProfile,
  | 'name'
  | 'birthDate'
  | 'city'
  | 'genres'
  | 'genreOther'
  | 'topBooks'
  | 'weekendIds'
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
    weekendIds: p.weekendIds,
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
    facts.weekendIds = weekendsGenre.values.weekendIds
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
