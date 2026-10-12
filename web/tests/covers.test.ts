import { describe, expect, it } from 'vitest'
import { coverHostAllowed, appleArtwork } from '../../supabase/functions/books/catalog'
import {
  cleanScreenTitle,
  cleanScreenTitles,
  englishTitle,
  imageExtension,
  isBookCoverPath,
  nameHash,
  pickWikiArticle,
  posterFromSeasons,
  sameBook,
  seasonSearchUrl,
  secretsMatch,
  splitYear,
  storedPath,
  thumbnailOf,
  wikiEndpoint,
  wikiPages,
  wikiQueryUrl,
} from '../../supabase/functions/books/covers'
import { coverPublicUrl } from '@/data/profile'
import { moreFromRow, NO_MORE } from '@/data/more'
import { moreShown } from '@/data/draft'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Covers stored with the book: the pure parts of the Edge Function (names, matching, the sources' query URLs),
 * which `books.test.ts` then drives end to end against a stub, and how the data layer reads what the database
 * keeps (paths in the bucket `covers` become public URLs).
 */

describe('the names of our copies', () => {
  it('a hash is 32 hex characters and the same for the same text', async () => {
    const a = await nameHash('https://is1-ssl.mzstatic.com/x/400x600bb.jpg')
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(await nameHash('https://is1-ssl.mzstatic.com/x/400x600bb.jpg')).toBe(a)
    expect(await nameHash('https://is1-ssl.mzstatic.com/y/400x600bb.jpg')).not.toBe(a)
  })

  it('what the path says is what the database accepts (books_cover_path)', async () => {
    const path = storedPath('books', await nameHash('x'), 'jpg')
    expect(isBookCoverPath(path)).toBe(true)
    expect(isBookCoverPath(storedPath('screens', await nameHash('x'), 'jpg'))).toBe(false)
    for (const bad of ['', null, 42, 'books/x.jpg', 'books/../../a.jpg', 'avatars/u/avatar.jpg', `${path}.gif`]) {
      expect(isBookCoverPath(bad)).toBe(false)
    }
  })

  it('the bucket takes JPEG, PNG and WebP; GIF and anything else are not kept', () => {
    const bytes = (...head: number[]) => Uint8Array.from([...head, ...new Array(16).fill(0)])
    expect(imageExtension(bytes(0xff, 0xd8, 0xff))).toBe('jpg')
    expect(imageExtension(bytes(0x89, 0x50, 0x4e, 0x47))).toBe('png')
    expect(imageExtension(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(imageExtension(new TextEncoder().encode('GIF89a......'))).toBeNull()
    expect(imageExtension(new TextEncoder().encode('<html>not a cover</html>'))).toBeNull()
    expect(imageExtension(new Uint8Array(4))).toBeNull()
  })

  it('Apple\'s artwork is asked for at the size the shelves need, Wikimedia is a cover host', () => {
    expect(appleArtwork('https://is1-ssl.mzstatic.com/image/x/Music/120x180bb.jpg', 400, 600)).toBe(
      'https://is1-ssl.mzstatic.com/image/x/Music/400x600bb.jpg',
    )
    expect(coverHostAllowed('https://upload.wikimedia.org/wikipedia/en/thumb/a/b/400px-X.jpg')).toBe(true)
    expect(coverHostAllowed('https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/X.jpg/500px-X.jpg?utm_source=de.wikipedia.org')).toBe(true)
    expect(coverHostAllowed('https://wikimedia.org.evil.example/x.jpg')).toBe(false)
    expect(coverHostAllowed('https://evil.example.com/x.jpg')).toBe(false)
    expect(coverHostAllowed('http://upload.wikimedia.org/x.jpg')).toBe(false)
  })
})

describe('titles of series and films', () => {
  it('"(2005)" marks a film', () => {
    expect(splitYear('Stolz und Vorurteil (2005)')).toEqual({ base: 'Stolz und Vorurteil', year: '2005' })
    expect(splitYear('Fleabag')).toEqual({ base: 'Fleabag', year: null })
    expect(splitYear('Babylon 5 (Serie)')).toEqual({ base: 'Babylon 5 (Serie)', year: null })
  })

  it('a title is one to 120 characters, three at most, none twice', () => {
    expect(cleanScreenTitle('  Normal   People ')).toBe('Normal People')
    expect(cleanScreenTitle('  ')).toBeNull()
    expect(cleanScreenTitle('x'.repeat(121))).toBeNull()
    expect(cleanScreenTitle(7)).toBeNull()
    expect(cleanScreenTitles(['Arcane', 'arcane', ' ', 'Fleabag', 'Bridgerton', 'Dark', 9])).toEqual([
      'Arcane',
      'Fleabag',
      'Bridgerton',
    ])
    expect(cleanScreenTitles('Arcane')).toEqual([])
  })

  it('a hit is the book when the titles are the same or one begins with the other', () => {
    expect(sameBook('Ich bin Legende', 'Ich bin Legende')).toBe(true)
    expect(sameBook('Ich bin Legende', 'Ich bin Legende: Roman')).toBe(true)
    expect(sameBook('Klara und die Sonne', 'Klára & die Sonne')).toBe(false)
    expect(sameBook('Legende', 'Legendary')).toBe(false)
    expect(sameBook('', '')).toBe(false)
  })
})

describe('the poster sources', () => {
  it('Apple TV: seasons of the series, German storefront, square art at poster size', () => {
    const url = new URL(seasonSearchUrl('https://itunes.apple.com/', 'Gilmore Girls'))
    expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      term: 'Gilmore Girls',
      media: 'tvShow',
      entity: 'tvSeason',
      country: 'de',
      limit: '10',
    })
    const body = {
      results: [
        { collectionName: 'Bridgerton, Staffel 1', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' },
        { collectionName: 'Gilmore Girls, Staffel 1', artworkUrl100: 'https://is1-ssl.mzstatic.com/b/100x100bb.jpg' },
      ],
    }
    expect(posterFromSeasons(body, 'Gilmore Girls')).toBe('https://is1-ssl.mzstatic.com/b/600x600bb.jpg')
    expect(posterFromSeasons(body, 'Fleabag')).toBeNull()
    expect(posterFromSeasons({ results: [] }, 'Fleabag')).toBeNull()
    expect(posterFromSeasons('nonsense', 'Fleabag')).toBeNull()
  })

  it('Wikipedia: the German article, then the English one it links to', () => {
    expect(wikiEndpoint('', 'de')).toBe('https://de.wikipedia.org/w/api.php')
    expect(wikiEndpoint('http://stub/wiki/', 'en')).toBe('http://stub/wiki/en/w/api.php')
    const url = new URL(wikiQueryUrl(wikiEndpoint('', 'de'), { generator: 'search', gsrsearch: 'Fleabag' }))
    expect(url.searchParams.get('prop')).toBe('pageimages|langlinks')
    expect(url.searchParams.get('lllang')).toBe('en')
    expect(url.searchParams.get('gsrsearch')).toBe('Fleabag')

    const pages = wikiPages({
      query: {
        pages: {
          '1': { title: 'Fleabag (Begriff)' },
          '2': { title: 'Fleabag', langlinks: [{ '*': 'Fleabag (TV series)' }] },
        },
      },
    })
    const page = pickWikiArticle(pages, 'fleabag')
    expect(page?.title).toBe('Fleabag')
    expect(thumbnailOf(page)).toBeNull()
    expect(englishTitle(page)).toBe('Fleabag (TV series)')
    expect(thumbnailOf({ title: 'x', thumbnail: { source: 'https://upload.wikimedia.org/a.jpg' } })).toBe(
      'https://upload.wikimedia.org/a.jpg',
    )
    expect(wikiPages(null)).toEqual([])
  })
})

describe('the operator\'s key', () => {
  it('equal secrets match, anything else does not, and an empty secret matches nothing', async () => {
    expect(await secretsMatch('abc', 'abc')).toBe(true)
    expect(await secretsMatch('abd', 'abc')).toBe(false)
    expect(await secretsMatch('', '')).toBe(false)
  })
})

describe('what the data layer makes of it', () => {
  const client = {
    storage: { from: (bucket: string) => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `http://x/storage/v1/object/public/${bucket}/${path}` } }) }) },
  } as unknown as SupabaseClient

  it('a stored path is a public URL in the bucket covers', () => {
    expect(coverPublicUrl(client, 'books/aa.jpg')).toBe('http://x/storage/v1/object/public/covers/books/aa.jpg')
  })

  it('screens carry their poster and TMDB entry; one without a poster reads null; SuB-Leichen carry their cover', () => {
    const url = (path: string) => coverPublicUrl(client, path)
    const more = moreFromRow(
      {
        screens: [
          { title: 'Fleabag', kind: 'tv', tmdb_id: 67070, year: 2016, poster: 'screens/a.jpg' },
          { title: 'Arcane', kind: 'tv', tmdb_id: 94605, year: 2021, poster: null },
          { title: 'Dark' },
        ],
        sub_books: [{ title: 'Ulysses', author: 'James Joyce', cover: 'books/b.jpg' }, { title: 'Emma' }],
      },
      url,
    )
    expect(more.screens).toEqual([
      { title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016, cover: 'http://x/storage/v1/object/public/covers/screens/a.jpg' },
      { title: 'Arcane', kind: 'tv', tmdbId: 94605, year: 2021, cover: null },
      { title: 'Dark', kind: null, tmdbId: null, year: null, cover: null },
    ])
    expect(more.subBooks).toEqual([
      { title: 'Ulysses', author: 'James Joyce', cover: 'http://x/storage/v1/object/public/covers/books/b.jpg' },
      { title: 'Emma', author: null, cover: null },
    ])
    // Nothing given: nothing, as before.
    expect(moreFromRow({})).toEqual(NO_MORE)
  })

  it('the form\'s preview shows the stored poster of a row, else the picked suggestion\'s', () => {
    const values = {
      screens: [
        { title: 'Arcane', kind: 'tv', tmdbId: 94605, year: 2021, cover: null, posterSource: '/arc12.jpg' },
        { title: 'Fleabag', kind: 'tv', tmdbId: 67070, year: 2016, cover: 'u1' },
        { title: ' ', kind: null, tmdbId: null, year: null, cover: null },
        { title: 'Dark', kind: null, tmdbId: null, year: null, cover: null },
      ],
      subBooks: [],
      readingLanguage: null,
      drinks: [],
      drinkOther: '',
      emojis: '',
      hobbies: [],
      hobbyOther: '',
      instagram: '',
      goodreads: '',
      reado: '',
      fable: '',
      bookie: '',
      tiktok: '',
    } as unknown as Parameters<typeof moreShown>[0]
    const shown = (picked?: (path: string) => string | null) => moreShown(values, null, undefined, picked).more.screens.map((s) => [s.title, s.cover])
    expect(shown((path) => `blob:${path}`)).toEqual([['Arcane', 'blob:/arc12.jpg'], ['Fleabag', 'u1'], ['Dark', null]])
    expect(shown()).toEqual([['Arcane', null], ['Fleabag', 'u1'], ['Dark', null]])
  })
})
