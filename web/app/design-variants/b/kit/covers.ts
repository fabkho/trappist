import { ref, watchEffect, type Ref } from 'vue'

/**
 * Book covers for the layout-B prototype, looked up by title and author. Dev only: the browser
 * asks Apple Books' search (CORS-open) and, failing that, Open Library directly. The app's own
 * path (the `books` Edge Function, which also streams the image so nobody else sees the member)
 * is what production would use, and it would store the picked cover with the book instead of
 * searching on every view (docs/design-variants/README.md, "Covers").
 */
const STORE = 'bookretreats.cover:'
const pending = new Map<string, Promise<string | null>>()

export function fold(text: string | null | undefined): string {
  return (text ?? '')
    .toLocaleLowerCase('de-DE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(der|die|das|the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

type AppleHit = { trackName?: string; artistName?: string; artworkUrl100?: string }

async function fromApple(title: string, author: string | null): Promise<string | null> {
  const term = encodeURIComponent(`${title} ${author ?? ''}`.trim())
  const response = await fetch(`https://itunes.apple.com/search?term=${term}&media=ebook&country=de&limit=10`)
  if (!response.ok) return null
  const { results } = (await response.json()) as { results: AppleHit[] }
  const wanted = fold(title)
  const lastName = fold(author).split(' ').pop() ?? ''
  const fits = (hit: AppleHit) => {
    const name = fold(hit.trackName)
    return (name.startsWith(wanted) || wanted.startsWith(name)) && (!lastName || fold(hit.artistName).includes(lastName))
  }
  const hit = results.find(fits) ?? results.find((r) => fold(r.trackName).includes(wanted))
  return hit?.artworkUrl100?.replace('100x100bb', '400x600bb') ?? null
}

async function fromOpenLibrary(title: string, author: string | null): Promise<string | null> {
  const query = new URLSearchParams({ title, limit: '1', fields: 'cover_i' })
  if (author) query.set('author', author)
  const response = await fetch(`https://openlibrary.org/search.json?${query}`)
  if (!response.ok) return null
  const { docs } = (await response.json()) as { docs: { cover_i?: number }[] }
  const id = docs[0]?.cover_i
  return id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : null
}

/** The cover's URL, or null when neither source knows the book. Remembered for the tab. */
export function coverUrl(title: string, author: string | null): Promise<string | null> {
  const key = `${fold(title)}|${fold(author)}`
  const stored = sessionStorage.getItem(STORE + key)
  if (stored !== null) return Promise.resolve(stored || null)
  let loading = pending.get(key)
  if (!loading) {
    loading = (async () => {
      const url = (await fromApple(title, author).catch(() => null)) ?? (await fromOpenLibrary(title, author).catch(() => null))
      sessionStorage.setItem(STORE + key, url ?? '')
      return url
    })()
    pending.set(key, loading)
  }
  return loading
}

type SeasonHit = { collectionName?: string; artworkUrl100?: string }

/** A series' artwork from Apple (TV seasons: square art), matched on the title. */
async function seasonArt(title: string): Promise<string | null> {
  const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(title)}&media=tvShow&entity=tvSeason&country=de&limit=10`)
  if (!response.ok) return null
  const { results } = (await response.json()) as { results: SeasonHit[] }
  const wanted = fold(title)
  const hit = results.find((r) => fold(r.collectionName).startsWith(wanted))
  return hit?.artworkUrl100?.replace('100x100bb', '600x600bb') ?? null
}

/** A film's or series' poster from Wikipedia's lead image (Apple's movie search answers nothing). */
type WikiPage = { title: string; thumbnail?: { source: string }; langlinks?: { '*': string }[] }

async function wiki(lang: string, params: Record<string, string>): Promise<WikiPage[]> {
  const query = new URLSearchParams({ action: 'query', ...params, prop: 'pageimages|langlinks', lllang: 'en', piprop: 'thumbnail', pithumbsize: '400', pilicense: 'any', format: 'json', origin: '*' })
  const response = await fetch(`https://${lang}.wikipedia.org/w/api.php?${query}`)
  if (!response.ok) return []
  const data = (await response.json()) as { query?: { pages?: Record<string, WikiPage> } }
  return Object.values(data.query?.pages ?? {})
}

/** German title as typed ("Stolz und Vorurteil (2005)") → its German article → the English one, whose lead image is the poster. */
async function wikipediaPoster(title: string): Promise<string | null> {
  const found = await wiki('de', { generator: 'search', gsrsearch: title, gsrlimit: '5' })
  const page = found.find((p) => fold(p.title) === fold(title)) ?? found.find((p) => fold(p.title).startsWith(fold(title)))
  if (page?.thumbnail) return page.thumbnail.source
  const english = page?.langlinks?.[0]?.['*'] ?? null
  const pages = english ? await wiki('en', { titles: english }) : await wiki('en', { generator: 'search', gsrsearch: title, gsrlimit: '1' })
  return pages[0]?.thumbnail?.source ?? null
}

/** The poster of a series or film (Serien & Filme), by its title; "(2005)" marks a film. */
export function posterUrl(title: string): Promise<string | null> {
  const key = `screen|${fold(title)}`
  const stored = sessionStorage.getItem(STORE + key)
  if (stored !== null) return Promise.resolve(stored || null)
  let loading = pending.get(key)
  if (!loading) {
    loading = (async () => {
      const year = title.match(/\((\d{4})\)\s*$/)?.[1]
      const base = title.replace(/\s*\(\d{4}\)\s*$/, '')
      const url = year
        ? ((await wikipediaPoster(title).catch(() => null)) ?? (await seasonArt(base).catch(() => null)))
        : ((await seasonArt(base).catch(() => null)) ?? (await wikipediaPoster(title).catch(() => null)))
      sessionStorage.setItem(STORE + key, url ?? '')
      return url
    })()
    pending.set(key, loading)
  }
  return loading
}

/** `undefined` while it is looked up, then the URL or null. `screen` looks for a poster instead. */
export function useCover(
  book: () => { title: string; author: string | null } | null,
  kind: () => 'book' | 'screen' = () => 'book',
): Ref<string | null | undefined> {
  const url = ref<string | null | undefined>(undefined)
  watchEffect((onCleanup) => {
    const current = book()
    let stale = false
    onCleanup(() => (stale = true))
    url.value = undefined
    if (!current?.title) {
      url.value = null
      return
    }
    const lookup = kind() === 'screen' ? posterUrl(current.title) : coverUrl(current.title, current.author)
    void lookup.then((found) => {
      if (!stale) url.value = found
    })
  })
  return url
}

/** A cloth for a book without a cover: one of the avatar tints, the same for the same title. */
export function clothOf(title: string): string {
  let hash = 0
  for (const char of fold(title)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `var(--color-avatar${(hash % 6) + 1})`
}
