import { describe, expect, it } from 'vitest'
import {
  candidateOf,
  cleanQuery,
  detailUrl,
  fromSearch,
  imageUrl,
  isPosterPath,
  isSize,
  pickBackfillHit,
  posterNameFrom,
  publicHit,
  searchUrl,
  splitYear,
  yearOf,
} from '../../supabase/functions/screens/tmdb'

/** The pure parts of the Edge Function `screens` (supabase/functions/screens): what is asked of TMDB and how it is read. */

const FLEABAG = { media_type: 'tv', id: 67070, name: 'Fleabag', original_name: 'Fleabag', first_air_date: '2016-07-21', poster_path: '/27vEYsRKa3eAniwmoccOoluEXQ1.jpg' }
const DUNE = { media_type: 'movie', id: 438631, title: 'Dune', original_title: 'Dune', release_date: '2021-09-15', poster_path: '/d5NXSklXo0qyIYkgV94XAgMIckC.jpg' }

describe('what is asked', () => {
  it('searches movies and series in German, one page, nothing adult', () => {
    const url = new URL(searchUrl('https://api.themoviedb.org/', 'Dark Matter', 'de-DE'))
    expect(url.origin + url.pathname).toBe('https://api.themoviedb.org/3/search/multi')
    expect(Object.fromEntries(url.searchParams)).toEqual({ query: 'Dark Matter', language: 'de-DE', include_adult: 'false', page: '1' })
  })

  it('asks one entry by kind and id, for the refresh', () => {
    expect(detailUrl('https://x/', 'tv', 70523, 'en-US')).toBe('https://x/3/tv/70523?language=en-US')
  })

  it('takes a query of two to 120 characters, spaces folded', () => {
    expect(cleanQuery('  Dark   Matter ')).toBe('Dark Matter')
    expect(cleanQuery('x')).toBeNull()
    expect(cleanQuery('x'.repeat(121))).toBeNull()
    expect(cleanQuery(42)).toBeNull()
  })

  it('lets only TMDB poster paths and our sizes through (nothing that leads elsewhere)', () => {
    expect(isPosterPath('/27vEYsRKa3eAniwmoccOoluEXQ1.jpg')).toBe(true)
    for (const bad of ['https://evil.example/x.jpg', '//evil.example/x.jpg', '/../x.jpg', '/a/b.jpg', '/x.gif', '/ab.jpg', '', null, 3]) {
      expect(isPosterPath(bad)).toBe(false)
    }
    expect(['w92', 'w154', 'w342'].every(isSize)).toBe(true)
    expect(isSize('original')).toBe(false)
    expect(imageUrl('https://image.tmdb.org/', 'w342', '/x1234.jpg')).toBe('https://image.tmdb.org/t/p/w342/x1234.jpg')
    expect(posterNameFrom('/x1234.jpg')).toBe('tmdb/x1234.jpg')
  })
})

describe('what comes back', () => {
  it('reads a series and a film: title, kind, year, poster', () => {
    expect(candidateOf(FLEABAG)).toMatchObject({ tmdb_id: 67070, kind: 'tv', title: 'Fleabag', year: 2016, poster: FLEABAG.poster_path })
    expect(candidateOf(DUNE)).toMatchObject({ tmdb_id: 438631, kind: 'movie', title: 'Dune', year: 2021 })
  })

  it('has no poster or year where TMDB has none, and refuses a poster path it does not know', () => {
    expect(candidateOf({ media_type: 'movie', id: 1, title: 'Stumm', release_date: '' })).toMatchObject({ year: null, poster: null })
    expect(candidateOf({ ...DUNE, poster_path: 'https://evil.example/x.jpg' })!.poster).toBeNull()
    expect(yearOf('2019-04-12')).toBe(2019)
    expect(yearOf('abcd')).toBeNull()
  })

  it('leaves out people and rows without an id or a name', () => {
    expect(candidateOf({ media_type: 'person', id: 1, name: 'Phoebe Waller-Bridge' })).toBeNull()
    expect(candidateOf({ media_type: 'tv', name: 'No id' })).toBeNull()
    expect(candidateOf({ media_type: 'tv', id: 5, name: '  ' })).toBeNull()
    expect(candidateOf({ media_type: 'tv', id: 5, name: 'x'.repeat(121) })).toBeNull()
  })

  it('lists films and series in TMDB\'s order, each entry once, at most eight', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...FLEABAG, id: i + 1, name: `Serie ${i + 1}` }))
    expect(fromSearch({ results: [FLEABAG, { media_type: 'person', id: 9, name: 'x' }, DUNE, FLEABAG] }).map((h) => h.title)).toEqual(['Fleabag', 'Dune'])
    expect(fromSearch({ results: many })).toHaveLength(8)
    expect(fromSearch({ results: 'nope' })).toEqual([])
    expect(fromSearch(null)).toEqual([])
    // A film and a series with one id are two entries.
    expect(fromSearch({ results: [{ ...DUNE, id: 5 }, { ...FLEABAG, id: 5 }] })).toHaveLength(2)
  })

  it('hands the phone the suggestion without the internals', () => {
    expect(publicHit(candidateOf(DUNE)!)).toEqual({ tmdb_id: 438631, kind: 'movie', title: 'Dune', year: 2021, poster: DUNE.poster_path })
  })
})

describe('the backfill\'s choice', () => {
  const hits = fromSearch({
    results: [
      { media_type: 'tv', id: 1, name: 'Dark Desire', original_name: 'Oscuro deseo', first_air_date: '2020-07-15' },
      { media_type: 'tv', id: 70523, name: 'Dark', original_name: 'Dark', first_air_date: '2017-12-01' },
      { media_type: 'movie', id: 2, title: 'Stolz und Vorurteil', original_title: 'Pride & Prejudice', release_date: '2005-09-16' },
      { media_type: 'movie', id: 3, title: 'Stolz und Vorurteil', original_title: 'Pride & Prejudice', release_date: '1995-01-01' },
    ],
  })

  it('splits "(2005)" off a typed title', () => {
    expect(splitYear('Stolz und Vorurteil (2005)')).toEqual({ base: 'Stolz und Vorurteil', year: 2005 })
    expect(splitYear('Dark')).toEqual({ base: 'Dark', year: null })
  })

  it('takes the first hit whose title is the typed one, folded (case, accents, punctuation)', () => {
    expect(pickBackfillHit('dark', hits)!.tmdb_id).toBe(70523)
    expect(pickBackfillHit('PRIDE & prejudice', hits)!.tmdb_id).toBe(2)
  })

  it('wants the year when the typed title carries one', () => {
    expect(pickBackfillHit('Stolz und Vorurteil (1995)', hits)!.tmdb_id).toBe(3)
    expect(pickBackfillHit('Stolz und Vorurteil (1999)', hits)).toBeNull()
  })

  it('takes nothing that merely resembles it: a wrong entry is worse than none', () => {
    expect(pickBackfillHit('Dar', hits)).toBeNull()
    expect(pickBackfillHit('Dark Desire Part 2', hits)).toBeNull()
    expect(pickBackfillHit('', hits)).toBeNull()
  })
})
