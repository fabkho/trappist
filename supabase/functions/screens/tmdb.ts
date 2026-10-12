// Series and films from TMDB: the pure parts (URLs, parsing, what may be asked for). No Deno, no network
// here, so Vitest runs this file as it runs books/catalog.ts; index.ts does the asking and the storing.
//
// TMDB's API: https://developer.themoviedb.org/reference/search-multi (search), /movie/{id} and /tv/{id}
// (one entry, for the refresh), images at https://image.tmdb.org/t/p/<size><poster_path>. The phone never
// talks to TMDB (docs: the privacy policy says so); the function does, with the v4 Read Access Token in its
// secret TMDB_TOKEN. Posters are copied once into our bucket and refreshed within TMDB's six months.

import { normalise } from '../books/catalog.ts'

export type ScreenKind = 'movie' | 'tv'

/** A suggestion of the palette: what set_screens() keeps, plus the poster's TMDB path. */
export type ScreenHit = {
  tmdb_id: number
  kind: ScreenKind
  title: string
  year: number | null
  /** TMDB's poster path (`/abc123.jpg`), null for none; the phone asks for the picture through the function. */
  poster: string | null
}

/** Internally a hit also knows the title it was released under, for the backfill's comparison. */
export type Candidate = ScreenHit & { original: string }

export const MAX_HITS = 8
export const MIN_QUERY = 2
export const MAX_QUERY = 120
export const TITLE_MAX = 120
/** Our stored copy: TMDB's w342, the shelves' poster size. */
export const STORED_SIZE = 'w342'
/** The palette's thumbnails. */
export const SIZES = ['w92', 'w154', 'w342'] as const
export type PosterSize = (typeof SIZES)[number]
export const MAX_POSTER_BYTES = 400 * 1024
/** German results first, English when German has none (a title without a German entry). */
export const LANGUAGES = ['de-DE', 'en-US'] as const
/** TMDB's terms: nothing cached for longer than six months. The refresh takes what is older than this. */
export const REFRESH_AFTER_DAYS = 150

/** What she typed, trimmed and folded of spaces; null when too short or long to search. */
export function cleanQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const q = value.replace(/\s+/g, ' ').trim()
  return q.length >= MIN_QUERY && q.length <= MAX_QUERY ? q : null
}

const trimBase = (base: string) => base.replace(/\/+$/, '')

/** `/search/multi`: movies, series and people; people are left out when parsing. */
export function searchUrl(base: string, query: string, language: string): string {
  const params = new URLSearchParams({ query, language, include_adult: 'false', page: '1' })
  return `${trimBase(base)}/3/search/multi?${params}`
}

/** One entry, for the refresh. */
export function detailUrl(base: string, kind: ScreenKind, id: number, language: string): string {
  return `${trimBase(base)}/3/${kind}/${id}?${new URLSearchParams({ language })}`
}

/** A poster path as TMDB gives it: one slash and a file name; nothing that could lead elsewhere. */
export function isPosterPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/[A-Za-z0-9_-]{4,80}\.(jpg|png|webp)$/.test(value)
}

export const isSize = (value: unknown): value is PosterSize => (SIZES as readonly string[]).includes(value as string)

/** The picture at one of our sizes. */
export function imageUrl(base: string, size: PosterSize, path: string): string {
  return `${trimBase(base)}/t/p/${size}${path}`
}

/** What a stored poster's name is made of: the same picture is one file, however often it is picked. */
export const posterNameFrom = (path: string) => `tmdb${path}`

type Row = {
  id?: unknown
  media_type?: unknown
  title?: unknown
  name?: unknown
  original_title?: unknown
  original_name?: unknown
  release_date?: unknown
  first_air_date?: unknown
  poster_path?: unknown
}

const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

/** The year of "2019-04-12" (a release or first air date); null when there is none. */
export function yearOf(date: unknown): number | null {
  const year = Number(text(date).slice(0, 4))
  return Number.isInteger(year) && year >= 1850 && year <= 2200 ? year : null
}

/**
 * One result row as a candidate; null for a person, a row without id or name, a name too long for a title.
 * `kind` stands for rows of /search/movie or detail answers that carry no media_type.
 */
export function candidateOf(row: unknown, kind?: ScreenKind): Candidate | null {
  const r = (row ?? {}) as Row
  const k = kind ?? (r.media_type === 'movie' || r.media_type === 'tv' ? r.media_type : null)
  if (!k || !Number.isInteger(r.id) || (r.id as number) <= 0) return null
  const title = text(k === 'movie' ? r.title : r.name)
  if (!title || title.length > TITLE_MAX) return null
  return {
    tmdb_id: r.id as number,
    kind: k,
    title,
    year: yearOf(k === 'movie' ? r.release_date : r.first_air_date),
    poster: isPosterPath(r.poster_path) ? r.poster_path : null,
    original: text(k === 'movie' ? r.original_title : r.original_name) || title,
  }
}

/** The answer of /search/multi as suggestions: films and series in TMDB's order, each entry once, at most eight. */
export function fromSearch(body: unknown): Candidate[] {
  const results = (body as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const seen = new Set<string>()
  const hits: Candidate[] = []
  for (const row of results) {
    const hit = candidateOf(row)
    if (!hit) continue
    const key = `${hit.kind}:${hit.tmdb_id}`
    if (seen.has(key)) continue
    seen.add(key)
    hits.push(hit)
    if (hits.length === MAX_HITS) break
  }
  return hits
}

/** What the phone gets: the suggestion without the internals. */
export const publicHit = ({ original: _original, ...hit }: Candidate): ScreenHit => hit

/** "Stolz und Vorurteil (2005)" → the title and the year in brackets, which marks the entry. */
export function splitYear(title: string): { base: string; year: number | null } {
  const year = title.match(/\((\d{4})\)\s*$/)?.[1]
  return { base: title.replace(/\s*\(\d{4}\)\s*$/, '').trim(), year: year ? Number(year) : null }
}

/**
 * The hit a typed title is: its title (or original title) is the same on the folded text, and, when the typed
 * title ends in "(2005)", the year too. The first such hit in TMDB's order; null when none is (a wrong match
 * is worse than none: the title stays as she typed it).
 */
export function pickBackfillHit(typed: string, hits: readonly Candidate[]): Candidate | null {
  const { base, year } = splitYear(typed)
  const wanted = normalise(base)
  if (!wanted) return null
  return (
    hits.find(
      (h) => (normalise(h.title) === wanted || normalise(h.original) === wanted) && (year === null || h.year === year),
    ) ?? null
  )
}
