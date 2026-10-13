// What the function `books` makes of Apple Books and Open Library (the book
// search in every book list of the profile). Plain TypeScript without Deno or
// npm imports, so the web app's Vitest suite reads it too (web/tests/books.test.ts).
//
// The approach and much of the code come from the owner's other app, Libellus
// (github.com/fabkho/libellus, MIT, same owner), its search sources:
//   web/app/data/apple.ts        storefronts, artwork sizes, splitAuthors
//   web/app/data/openLibrary.ts  the reduced field list, cleanTitle, the language hint
//   web/app/data/merge.ts        normalise, mainTitle, matchQuality, rankScore,
//                                one row per book (title and first author)
//   web/app/data/entities.ts     decodeEntities
// What changed for a suggestion list (see docs/parity.md, "Buchsuche"): only a
// title, an author, a year and a cover come out, plus the ISBN (Open Library's, a
// German 13-digit one first) and the Klappentext (Apple's description) for the
// sheet another member's book opens (no editions, Catalogue or Library); a genre-only subtitle ("Roman", "Thriller") goes; an Open Library
// work offers its German edition's title and its own and shows the one the
// query matches; the year is the earliest any source knows (the book's, not
// the ebook's); only the German storefront is asked (one Apple call a query);
// Open Library gets the last word as a prefix (openLibraryQuery); edition notes
// and Apple's translators go; German study guides sink like summaries.
//
// Privacy (like the GIF search): the phone never talks to Apple or Open
// Library. The function asks them from our server with the typed words only,
// and streams the covers through itself.

// ---------------------------------------------------------------- the answer

/** One suggestion as the app gets it. `cover` is only ever fetched by the function (`GET ?cover=`). */
export type BookHit = {
  title: string
  author: string
  year: number | null
  cover: string | null
  /** ISBN-13 or -10 (digits) of an edition Open Library knows; null when no source names one. */
  isbn: string | null
  /** The Klappentext as plain text (Apple's description), at most BLURB_MAX characters; null when unknown. */
  blurb: string | null
}

/** The Klappentext the profile stores (books_blurb_len). */
export const BLURB_MAX = 2000

/** How many suggestions the list shows. */
export const MAX_HITS = 8
/** Below this many characters nothing is asked (Libellus: MIN_QUERY_LENGTH). */
export const MIN_QUERY = 2
export const MAX_QUERY = 120
/** The field lengths the profile stores (web/app/data/profile.ts). */
export const TITLE_MAX = 120
export const AUTHOR_MAX = 80
/** How many each source is asked for: enough to merge and rank, few enough to answer fast. */
export const APPLE_LIMIT = 15
export const OPENLIBRARY_LIMIT = 10
/** A cover streamed to the app may be at most this big. */
export const MAX_COVER_BYTES = 400 * 1024

/** Apple's German storefront: German editions (and covers) first; it sells English ebooks too. */
export const APPLE_COUNTRY = 'de'
/** Open Library's language hint: the edition it brings along is the German one where there is one. */
export const OPENLIBRARY_LANGUAGE = 'de'

/** Open Library: only what a suggestion and the ranking read (Libellus: OPENLIBRARY_FIELDS, reduced). */
export const OPENLIBRARY_FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'isbn',
  'cover_i',
  'readinglog_count',
  'ratings_count',
  'editions',
  'editions.key',
  'editions.title',
  'editions.cover_i',
  'editions.language',
].join(',')

/** The query as it is sent: trimmed, inner space folded, at most MAX_QUERY characters; null when too short. */
export function cleanQuery(q: unknown): string | null {
  if (typeof q !== 'string') return null
  const text = q.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY)
  return text.length >= MIN_QUERY ? text : null
}

const trimBase = (base: string) => base.replace(/\/+$/, '')

/** The iTunes Search API, ebooks only, in the German storefront (Libellus: createApple's `search`). */
export function appleSearchUrl(base: string, q: string): string {
  const params = new URLSearchParams({
    term: q,
    media: 'ebook',
    entity: 'ebook',
    country: APPLE_COUNTRY,
    limit: String(APPLE_LIMIT),
  })
  return `${trimBase(base)}/search?${params}`
}

/**
 * What Open Library is asked: the words without Solr's syntax, the last one as
 * a prefix ("I am Leg" → "I am Leg*"). New here: Libellus searches whole
 * words, but a suggestion list is asked while she types, and Open Library (a
 * Solr index) matches no half word on its own; Apple does, a little.
 */
export function openLibraryQuery(q: string): string {
  const words = q
    .replace(/[+\-!(){}[\]^"~*?:\\/&|]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return ''
  const last = words.length - 1
  if (/^[\p{L}\p{N}]{2,}$/u.test(words[last]!)) words[last] = `${words[last]}*`
  return words.join(' ')
}

/** Open Library's search with the reduced fields and the German hint (Libellus: createOpenLibrary's `ask`). */
export function openLibrarySearchUrl(base: string, q: string): string {
  const params = new URLSearchParams({
    q: openLibraryQuery(q),
    fields: OPENLIBRARY_FIELDS,
    limit: String(OPENLIBRARY_LIMIT),
    lang: OPENLIBRARY_LANGUAGE,
  })
  return `${trimBase(base)}/search.json?${params}`
}

// ------------------------------------------------------- entities (Libellus)

/** Named entities, case-sensitive (Libellus web/app/data/entities.ts, unchanged). */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  quot: '"', amp: '&', apos: "'", lt: '<', gt: '>', nbsp: ' ',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', prime: '′', Prime: '″',
  laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›',
  copy: '©', reg: '®', trade: '™', deg: '°', sect: '§', para: '¶', euro: '€', pound: '£',
  iexcl: '¡', iquest: '¿', times: '×', divide: '÷', shy: '',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç',
  Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï',
  ETH: 'Ð', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö', Oslash: 'Ø',
  Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý', THORN: 'Þ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï',
  eth: 'ð', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', thorn: 'þ', yuml: 'ÿ',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Zcaron: 'Ž', zcaron: 'ž',
}
const BASIC = ['amp', 'lt', 'gt', 'quot', 'apos', 'nbsp']

/** `&amp;`, `&ldquo;`, `&#8220;`, `&#x201C;` → the character; anything unknown as it was (Libellus). */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : whole
    }
    const direct = NAMED_ENTITIES[name]
    if (direct !== undefined) return direct
    const lower = name.toLowerCase()
    return BASIC.includes(lower) ? NAMED_ENTITIES[lower]! : whole
  })
}

// ----------------------------------------------------- normalising (Libellus)

const LETTERS: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd', þ: 'th', ı: 'i' }

/** "Klára & the Sun!" → "klara and the sun" (Libellus merge.ts, unchanged). */
export function normalise(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ßøæœłđþı]/g, (letter) => LETTERS[letter] ?? letter)
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** The title before its subtitle: "Piranesi: Drawings" → "Piranesi" (Libellus). */
export function mainTitle(title: string): string {
  return title.split(/\s*[:(\[]|\s+[-–—]\s+|\.\s/)[0] ?? title
}

/** Library-catalogue punctuation at the end of a title ("Piranesi.", "Emma /") goes (Libellus openLibrary.ts). */
export function cleanTitle(title: string): string {
  return title.replace(/[\s/:;,.]+$/, '').trim()
}

/**
 * A subtitle that only names the genre goes: "Ich bin Legende: Roman" →
 * "Ich bin Legende", "Der Schwarm – Thriller" → "Der Schwarm". New here
 * (Libellus keeps the edition's full title): a profile list names the book,
 * not the edition. A real subtitle ("Piranesi: Drawings") stays.
 */
const GENRE_ONLY =
  /(?:\s*[:.]\s*|\s+[-–—|]\s+|\s*\(\s*)(?:ein(?:e)?\s+|a\s+)?(?:roman|romane|novel|thriller|krimi|kriminalroman|psychothriller|erzählung|erzählungen|novelle|gedichte|stories|short stories|fantasy|fantasyroman|liebesroman|jugendbuch|sachbuch|biografie|biographie)(?:\s*\))?(?:\s*[|:–—-].*)?$/i
/** An edition's note at the end: "(Enhanced Edition)", "(German Edition)", "(Ungekürzte Lesung)". */
const EDITION_NOTE = /\s*[([](?:[^()[\]]*\b(?:edition|ausgabe|auflage|lesung|gekürzt|ungekürzt|ungekuerzt|neuübersetzung)\b[^()[\]]*)[)\]]\s*$/i
export function bookTitle(raw: string): string {
  const title = cleanTitle(decodeEntities(raw).replace(/\s+/g, ' ').trim()).replace(EDITION_NOTE, '').trim()
  const stripped = title.replace(GENRE_ONLY, '').trim()
  return (stripped || title).slice(0, TITLE_MAX)
}

const NAME_SUFFIX = /^(?:Jr\.?|Sr\.?|II|III|IV|PhD)$/i

/** "Edward Gibbon, Gian Battista Piranesi & Daniel J. Boorstin" → three authors (Libellus apple.ts, unchanged). */
export function splitAuthors(artistName: string | undefined): string[] {
  const parts = (artistName ?? '')
    .split(/\s*,\s*|\s+&\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
  const authors: string[] = []
  for (const part of parts) {
    if (NAME_SUFFIX.test(part) && authors.length) authors[authors.length - 1] += `, ${part}`
    else authors.push(part)
  }
  return authors
}

/** The author field's text: the first two, "A und B", within the field's length. */
export function authorLine(authors: readonly string[]): string {
  const names = authors.map((name) => name.trim()).filter(Boolean)
  const line = names.length > 2 ? `${names[0]} u. a.` : names.join(' und ')
  return line.slice(0, AUTHOR_MAX)
}

// -------------------------------------------------------- ranking (Libellus)

/** How well a book matches the query, 0–100 (Libellus merge.ts, unchanged). */
export const MATCH = {
  title: 100,
  mainTitle: 92,
  titleAndAuthor: 88,
  author: 85,
  titleStart: 80,
  titleWordStart: 75,
  firstAuthorWords: 70,
  titleWords: 65,
  titleAndAuthorWords: 55,
  otherAuthorWords: 45,
  someWords: 40,
} as const

function allBegin(query: readonly string[], words: readonly string[]): boolean {
  return query.every((q) => words.some((word) => word.startsWith(q)))
}
function words(text: string): string[] {
  return text ? text.split(' ') : []
}

export function matchQuality(query: string, book: { title: string; authors: readonly string[] }): number {
  const q = normalise(query)
  if (!q) return 0
  const qWords = words(q)
  const title = normalise(book.title)
  const main = normalise(mainTitle(book.title))
  const titleWords = words(title)
  const mainWords = words(main)
  const authors = book.authors.map(normalise)
  const firstAuthor = words(authors[0] ?? '')
  const otherAuthors = authors.slice(1).flatMap(words)

  if (title === q) return MATCH.title
  if (main === q) return MATCH.mainTitle
  if (
    mainWords.length > 0 &&
    mainWords.every((word) => qWords.includes(word)) &&
    qWords.some((word) => !mainWords.includes(word)) &&
    allBegin(
      qWords.filter((word) => !mainWords.includes(word)),
      firstAuthor,
    )
  ) {
    return MATCH.titleAndAuthor
  }
  if (authors[0] === q) return MATCH.author
  if (title.startsWith(`${q} `)) return MATCH.titleStart
  if (title.startsWith(q)) return MATCH.titleWordStart
  if (allBegin(qWords, firstAuthor)) return MATCH.firstAuthorWords
  if (allBegin(qWords, titleWords)) return MATCH.titleWords
  if (allBegin(qWords, otherAuthors)) return MATCH.otherAuthorWords
  if (allBegin(qWords, [...titleWords, ...firstAuthor, ...otherAuthors])) return MATCH.titleAndAuthorWords
  const everything = [...titleWords, ...firstAuthor, ...otherAuthors]
  const share = qWords.filter((word) => everything.some((w) => w.startsWith(word))).length / qWords.length
  return Math.round(MATCH.someWords * share)
}

/** Libellus RANK without the Library: exact title-and-author up, summaries and coverless rows down. */
export const RANK = { titleAndAuthor: 15, summary: -60, coverless: -10 } as const

const SUMMARY =
  /\b(?:summary|summaries|study guide|cliffs ?notes|spark ?notes|book review|key takeaways|chapter by chapter|zusammenfassung|lekture ?hilfe|interpretation|konigs erlauterungen|ein vergleich|am beispiel|analyse|hausarbeit|seminararbeit|bachelorarbeit|masterarbeit)\b/

/** A summary or study guide of another book (Libellus isSummary, plus the German kinds). */
export function isSummary(title: string): boolean {
  return SUMMARY.test(normalise(title))
}

/** Blank books sold as books (calendars, notebooks): never what she means. New here. */
const NOISE = /\b(?:kalender|notizbuch|notebook|journal|planner|planer|malbuch|ausmalbuch)\b/

export function rankScore(query: string, title: string, quality: number, covered: boolean, author = ''): number {
  let score = quality
  if (NOISE.test(normalise(`${title} ${author}`)) && !NOISE.test(normalise(query))) score += RANK.summary
  const exact = quality === MATCH.title || quality === MATCH.mainTitle || quality === MATCH.titleAndAuthor
  if (!covered && !exact) score += RANK.coverless
  if (quality === MATCH.titleAndAuthor) score += RANK.titleAndAuthor
  if (isSummary(title) && !SUMMARY.test(normalise(query))) score += RANK.summary
  return score
}

/** Below this a result shares too little with the query to be offered. */
export const MIN_QUALITY = 21

// ------------------------------------------------------------- the sources

export type AppleItem = {
  kind?: string
  trackId?: number
  trackName?: string
  artistName?: string
  releaseDate?: string
  artworkUrl100?: string
  artworkUrl60?: string
  userRatingCount?: number
  description?: string
}

export type OpenLibraryDoc = {
  key?: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  isbn?: string[]
  cover_i?: number
  ratings_count?: number
  readinglog_count?: number
  editions?: { docs?: { key?: string; title?: string; cover_i?: number; language?: string[] }[] }
}

/** One edition one source found, before merging. */
export type Candidate = {
  /** The titles it may be shown by, the preferred first (an Open Library work: its German edition's, then its own). */
  titles: string[]
  authors: string[]
  year: number | null
  cover: string | null
  popularity: number
  isbn?: string | null
  blurb?: string | null
  source: 'apple' | 'openlibrary'
}

const ARTWORK_SIZE = /\/\d+x\d+bb\.(?:jpg|jpeg|png|webp)$/

/** An Apple artwork URL at another size (Libellus appleArtwork): the list's thumbnail, 3× its 40 × 60. */
export function appleArtwork(url: string, width = 120, height = 180): string {
  return ARTWORK_SIZE.test(url) ? url.replace(ARTWORK_SIZE, `/${width}x${height}bb.jpg`) : url
}

/** Open Library's cover by id, size M (180 px wide; S is 38 px, too small even at 1×). */
export function openLibraryCover(base: string, coverId: number): string {
  return `${trimBase(base)}/b/id/${coverId}-M.jpg`
}

/** Apple's description (HTML with <br/> and entities) as plain text: paragraphs kept, cut at a word within BLURB_MAX; null when empty. */
export function blurbText(html: string | undefined): string | null {
  if (!html) return null
  const text = decodeEntities(
    html
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[_\-=\s]{6,}$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!text) return null
  if (text.length <= BLURB_MAX) return text
  const cut = text.slice(0, BLURB_MAX - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), BLURB_MAX / 2)).trimEnd()}…`
}

/** The ISBN to keep out of Open Library's list: a German 13-digit one, else any 13-digit, else a 10-digit; null for none. */
export function pickIsbn(list: readonly unknown[] | undefined): string | null {
  const all = (list ?? []).filter((x): x is string => typeof x === 'string').map((x) => x.replace(/[-\s]/g, ''))
  const thirteen = all.filter((x) => /^97[89][0-9]{10}$/.test(x))
  return (
    thirteen.find((x) => x.startsWith('9783')) ?? thirteen[0] ?? all.find((x) => /^[0-9]{9}[0-9Xx]$/.test(x)) ?? null
  )
}

/** Apple's ebook results as candidates (Libellus snapshotFromApple, reduced). */
export function fromApple(body: unknown): Candidate[] {
  const results = (body as { results?: AppleItem[] })?.results
  if (!Array.isArray(results)) return []
  return results.flatMap((item) => {
    if (item.kind && item.kind !== 'ebook') return []
    const title = bookTitle(item.trackName ?? '')
    if (!item.trackId || !title) return []
    const artwork = item.artworkUrl100 ?? item.artworkUrl60
    const year = Number(item.releaseDate?.slice(0, 4))
    return [
      {
        titles: [title],
        // Apple names the translator among the authors ("J.K. Rowling, Klaus Fritz"): the first only.
        authors: splitAuthors(decodeEntities(item.artistName ?? '')).slice(0, 1),
        year: Number.isInteger(year) && year > 0 ? year : null,
        cover: artwork ? appleArtwork(artwork) : null,
        popularity: item.userRatingCount ?? 0,
        blurb: blurbText(item.description),
        source: 'apple' as const,
      },
    ]
  })
}

/** Open Library's works as candidates: the German edition's title and the work's (Libellus snapshotFromOpenLibrary, reduced). */
export function fromOpenLibrary(body: unknown, coversBase: string): Candidate[] {
  const docs = (body as { docs?: OpenLibraryDoc[] })?.docs
  if (!Array.isArray(docs)) return []
  return docs.flatMap((doc) => {
    const edition = doc.editions?.docs?.[0]
    // The edition Open Library brings along fits the query and, where it can, German; one in
    // another language ("I͡A - legenda") is only shown when the query matches it better.
    const german = edition?.language?.includes('ger') ?? false
    const titles = (german ? [edition?.title, doc.title] : [doc.title, edition?.title])
      .map((title) => bookTitle(title ?? ''))
      .filter((title, index, all) => title && all.indexOf(title) === index)
    if (!titles.length) return []
    const coverId = edition?.cover_i ?? doc.cover_i
    return [
      {
        titles,
        authors: (doc.author_name ?? []).map((name) => name.trim()).filter(Boolean),
        year: doc.first_publish_year && doc.first_publish_year > 0 ? doc.first_publish_year : null,
        cover: coverId && coverId > 0 ? openLibraryCover(coversBase, coverId) : null,
        popularity: (doc.readinglog_count ?? 0) + (doc.ratings_count ?? 0),
        isbn: pickIsbn(doc.isbn),
        source: 'openlibrary' as const,
      },
    ]
  })
}

// -------------------------------------------------------------- merging

/** What makes two editions the same book: main title and first author (Libellus workKey, on the main title). */
export function bookKey(title: string, authors: readonly string[]): string {
  return `${normalise(mainTitle(title))}|${normalise(authors[0] ?? '')}`
}

/**
 * The suggestions for a query, best first, at most MAX_HITS (Libellus
 * mergeResults, without Catalogue and Library):
 * 1. Each candidate is shown by the title of its own the query matches best
 *    (an Open Library work: the German edition's title wins a tie).
 * 2. One row per book (main title and first author): Apple's edition first
 *    (its cover CDN is the fast one, docs/covers.md in Libellus), then the
 *    first with a cover, then the first; the earliest year any of them knows.
 * 3. Ranked by rankScore, then cover, popularity, the order found (Apple,
 *    German storefront, first). Rows matching too little are left out.
 */
export function mergeBooks(query: string, answers: { apple?: readonly Candidate[]; openlibrary?: readonly Candidate[] }): BookHit[] {
  type Row = { title: string; authors: string[]; quality: number; candidate: Candidate; order: number }
  const groups = new Map<string, Row[]>()
  let order = 0
  for (const candidate of [...(answers.apple ?? []), ...(answers.openlibrary ?? [])]) {
    let best = candidate.titles[0]!
    let quality = matchQuality(query, { title: best, authors: candidate.authors })
    for (const title of candidate.titles.slice(1)) {
      const q = matchQuality(query, { title, authors: candidate.authors })
      if (q > quality) {
        best = title
        quality = q
      }
    }
    const row: Row = { title: best, authors: candidate.authors, quality, candidate, order: order++ }
    const key = bookKey(best, candidate.authors)
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }

  const ranked = [...groups.values()].map((group) => {
    const pick =
      group.find((row) => row.candidate.source === 'apple' && row.candidate.cover) ??
      group.find((row) => row.candidate.cover) ??
      group[0]!
    const quality = Math.max(...group.map((row) => row.quality))
    const years = group.map((row) => row.candidate.year).filter((year): year is number => year !== null)
    const authors = pick.authors.length ? pick.authors : (group.find((row) => row.authors.length)?.authors ?? [])
    return {
      hit: {
        title: pick.title,
        author: authorLine(authors),
        year: years.length ? Math.min(...years) : null,
        cover: pick.candidate.cover,
        // Apple knows the Klappentext, Open Library the ISBN: a book found by both has both.
        isbn: group.find((row) => row.candidate.isbn)?.candidate.isbn ?? null,
        blurb: group.find((row) => row.candidate.blurb)?.candidate.blurb ?? null,
      } satisfies BookHit,
      quality,
      score: rankScore(query, pick.title, quality, Boolean(pick.candidate.cover), authorLine(authors)),
      popularity: Math.max(...group.map((row) => row.candidate.popularity)),
      order: group[0]!.order,
    }
  })
  return ranked
    .filter((row) => row.quality >= MIN_QUALITY)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(Boolean(b.hit.cover)) - Number(Boolean(a.hit.cover)) ||
        b.popularity - a.popularity ||
        a.order - b.order,
    )
    .slice(0, MAX_HITS)
    .map((row) => row.hit)
}

// --------------------------------------------------------------- authors

/**
 * The author search behind the profile field "Auto-Buy-Autor:innen": names only (no books, no covers), from
 * Open Library's author index alone. It is noisy (one author twice, "Hoover, Colleen", a translator and an
 * author in one string, people nobody reads), so the answer is cleaned and ranked here, not by the app.
 */

/** One suggestion as the app gets it: Open Library's author key, her name, her best-known work, how many works. */
export type AuthorHit = { key: string; name: string; top_work: string | null; works: number }

/** How many names the list shows. */
export const MAX_AUTHORS = 8
/** How many each author request asks for (a name is spelled several ways, so more than the list shows). */
export const AUTHORS_LIMIT = 20
/** Fewer useful names than this from the exact words: the prefix is asked too. */
export const AUTHORS_ENOUGH = 3
/** An author with fewer works is no author a member reads (Open Library's index has many stubs). */
export const AUTHOR_MIN_WORKS = 2
export const AUTHOR_KEY = /^OL\d{1,12}A$/

/** What an author suggestion reads of Open Library's `search/authors.json`. */
export const OPENLIBRARY_AUTHOR_FIELDS = ['key', 'name', 'top_work', 'work_count', 'readinglog_count'].join(',')

export type OpenLibraryAuthorDoc = {
  key?: string
  name?: string
  top_work?: string
  work_count?: number
  readinglog_count?: number
}

/** An author Open Library found that passed the first clean-up, before merging. */
export type AuthorCandidate = { key: string; name: string; topWork: string | null; works: number; reads: number }

/**
 * Open Library's author search. It matches whole words only ("colleen hoo" finds nobody) and has no sort, so
 * there are two questions: the words as typed, and (`prefix`) the last word as a prefix ("colleen hoo*"), which
 * finds her mid-word but ranks a bare short prefix badly. Null when the query has no words left after Solr's
 * syntax is taken out.
 */
export function openLibraryAuthorsUrl(base: string, q: string, options: { prefix?: boolean } = {}): string | null {
  const words = q
    .replace(/[+\-!(){}[\]^"~*?:\\/&|]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return null
  if (options.prefix) {
    const last = words.length - 1
    if (!/^[\p{L}\p{N}]+$/u.test(words[last]!)) return null
    words[last] = `${words[last]}*`
  }
  const params = new URLSearchParams({ q: words.join(' '), limit: String(AUTHORS_LIMIT), fields: OPENLIBRARY_AUTHOR_FIELDS })
  return `${trimBase(base)}/search/authors.json?${params}`
}

/**
 * A name as a set of words, so "Hoover, Colleen", "colleen hoover" and "COLLEEN  HOOVER." are one key (the same
 * idea as the database's matching_author_key: case, accents, ß, punctuation and word order ignored).
 */
export function authorNameKey(name: string): string {
  return normalise(name)
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ')
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/** The authors in Open Library's answer worth a look: a real key, a name, at least two works. Anything else is left out. */
export function fromOpenLibraryAuthors(body: unknown): AuthorCandidate[] {
  const docs = (body as { docs?: unknown } | null)?.docs
  if (!Array.isArray(docs)) return []
  const found: AuthorCandidate[] = []
  for (const doc of docs as OpenLibraryAuthorDoc[]) {
    if (!doc || typeof doc !== 'object') continue
    const key = typeof doc.key === 'string' ? doc.key.trim() : ''
    const name = typeof doc.name === 'string' ? doc.name.replace(/\s+/g, ' ').trim().slice(0, AUTHOR_MAX) : ''
    const works = count(doc.work_count)
    if (!AUTHOR_KEY.test(key) || !name || !authorNameKey(name) || works < AUTHOR_MIN_WORKS) continue
    const topWork = typeof doc.top_work === 'string' ? doc.top_work.replace(/\s+/g, ' ').trim() : ''
    found.push({ key, name, topWork: topWork || null, works, reads: count(doc.readinglog_count) })
  }
  return found
}

/** Better first: more readers, then more works (a tie keeps the order Open Library gave). */
const byReaders = (a: AuthorCandidate, b: AuthorCandidate) => b.reads - a.reads || b.works - a.works

/** "Hoover, Colleen" or "Pauline Vidal (Traduction) Colleen Hoover": a name to show only when there is no other. */
const messyName = (name: string) => name.includes(',') || name.includes('(')

/**
 * The lists of authors (the exact words' first, then the prefix's) as one list of names: one entry per name key
 * (the one with the most readers, then the most works, then the first), shown by the cleanest spelling of that
 * key (no comma, no bracket); the most-read first, at most MAX_AUTHORS.
 */
export function mergeAuthors(lists: readonly (readonly AuthorCandidate[])[]): AuthorHit[] {
  const groups = new Map<string, AuthorCandidate[]>()
  for (const candidate of lists.flat()) {
    const key = authorNameKey(candidate.name)
    groups.set(key, [...(groups.get(key) ?? []), candidate])
  }
  const best: AuthorCandidate[] = []
  for (const group of groups.values()) {
    const winner = [...group].sort(byReaders)[0]!
    const clean = messyName(winner.name) ? group.find((c) => !messyName(c.name)) : undefined
    best.push(clean ? { ...winner, name: clean.name } : winner)
  }
  return best
    .map((candidate, order) => ({ candidate, order }))
    .sort((a, b) => byReaders(a.candidate, b.candidate) || a.order - b.order)
    .slice(0, MAX_AUTHORS)
    .map(({ candidate: c }) => ({ key: c.key, name: c.name, top_work: c.topWork, works: c.works }))
}

// ---------------------------------------------------------------- covers

/** The cover hosts the function fetches from: Apple's CDN, Open Library's covers and the Internet Archive it redirects to, and Wikimedia (a series' poster). */
export function coverHostAllowed(url: string, extraHosts: readonly string[] = []): boolean {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname
    if (extraHosts.includes(host)) return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    if (parsed.protocol !== 'https:') return false
    return /(^|\.)mzstatic\.com$/.test(host) || host === 'covers.openlibrary.org' || /(^|\.)archive\.org$/.test(host) || /(^|\.)wikimedia\.org$/.test(host)
  } catch {
    return false
  }
}

/** JPEG, PNG, WebP or GIF by its first bytes: nothing else is streamed on. */
export function looksLikeImage(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  return (
    (bytes[0] === 0xff && bytes[1] === 0xd8) ||
    ascii(1, 4) === 'PNG' ||
    ascii(0, 4) === 'GIF8' ||
    (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP')
  )
}
