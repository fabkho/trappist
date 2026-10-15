/**
 * "Mehr über dich" (SPEC.md §4.2): the optional profile fields, stored
 * structured so a later matching feature can compare profiles field by field.
 * The reading languages' keys live here; drinks and hobbies are the Orga's
 * lists in the database (`app/data/options.ts`), labels included.
 *
 * Framework-free like the rest of `app/data/`, so Vitest drives it in Node.
 */

// ------------------------------------------------------------------ the keys

/** Lesesprache: exactly one. */
export const READING_LANGUAGES = ['de', 'en', 'mixed'] as const
export type ReadingLanguage = (typeof READING_LANGUAGES)[number]

/** Lese-Format: any of the three (`profiles.reading_formats`). */
export const READING_FORMATS = ['print', 'ebook', 'audio'] as const
export type ReadingFormat = (typeof READING_FORMATS)[number]

/**
 * Haustiere (`profiles.pets`): any of the seven, or „Keine“ (`none`), which stands alone: she answered, and the
 * answer is no animal. An empty list is not answered.
 */
export const PETS = ['dog', 'cat', 'rabbit', 'bird', 'fish', 'horse', 'reptile'] as const
export const PET_NONE = 'none'
export type Pet = (typeof PETS)[number] | typeof PET_NONE

/**
 * SuB-Höhe: the chip (`profiles.sub_range`) and the exact number she may add (`profiles.sub_count`). The range
 * follows the number, lower bound inclusive: 20 is „20–50“, 50 is „50–100“ (the database holds them to it).
 */
export const SUB_RANGES = ['lt20', '20_50', '50_100', '100_200', '200plus'] as const
export type SubRange = (typeof SUB_RANGES)[number]
export const SUB_COUNT_MAX = 9999

/** The range an exact number falls in. */
export function subRangeOf(count: number): SubRange {
  if (count < 20) return 'lt20'
  if (count < 50) return '20_50'
  if (count < 100) return '50_100'
  if (count < 200) return '100_200'
  return '200plus'
}

/**
 * The number field as typed: blank is none, digits are the count; anything else (or more than `SUB_COUNT_MAX`) is a
 * problem, which the form says before it sends anything.
 */
export function parseSubCount(text: string | null | undefined): { count: number | null; problem: boolean } {
  const trimmed = (text ?? '').trim()
  if (trimmed === '') return { count: null, problem: false }
  if (!/^\d{1,4}$/.test(trimmed)) return { count: null, problem: true }
  return { count: Number(trimmed), problem: false }
}

/**
 * Auto-Buy-Autor:innen: the authors whose every book she buys unseen, none to ten (`public.autobuy_authors`,
 * set_autobuy_authors()). One is picked in the author search (Open Library: her key `OL…A`, her best-known work) or
 * typed as it is (no key). A shared one is a reason in matching.
 */
export const AUTOBUY_MAX = 10
export const AUTOBUY_NAME_MAX = 120
/** Her best-known work as the search gives it; what the database does not take (its 200) is cut at the pick. */
export const AUTOBUY_TOP_WORK_MAX = 200

/** One of her Auto-Buy-Autor:innen as it is shown; `olKey` and `topWork` are null for a name typed as it is. */
export type AutobuyAuthor = { name: string; olKey: string | null; topWork: string | null }

const AUTHOR_NAME_ARTICLES = new Set(['der', 'die', 'das', 'the', 'a', 'an', 'ein', 'eine', 'und', 'and'])

/**
 * An author's name as the database compares it (`matching_author_key()`): case, accents, ß and punctuation
 * folded, the words in any order, so „Hoover, Colleen“ is „Colleen Hoover“. Empty for a name with no letters.
 */
export function authorNameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    // The articles `matching_fold()` leaves out, so „The Weeknd“ and „Weeknd“ are one name here as there.
    .filter((word) => word && !AUTHOR_NAME_ARTICLES.has(word))
    .sort()
    .join(' ')
}

/**
 * What a place holds after she confirmed the name in the search's „… so eintragen“ row (or Return) as it stands:
 * the same author (the name folds to the same key as before) keeps what the search gave, her Open Library key and
 * her best-known work, and the spelling Open Library has, because matching joins on them; a different name is a
 * name typed as it is, alone.
 */
export function retypedAuthor(previous: AutobuyAuthor, name: string): AutobuyAuthor {
  const same = previous.olKey && authorNameKey(previous.name) !== '' && authorNameKey(previous.name) === authorNameKey(name)
  return same ? { ...previous } : { name, olKey: null, topWork: null }
}

/**
 * Drink der Wahl and Hobbys: keys of the Orga's lists (`app/data/options.ts`, kinds `drink` and
 * `hobby`) or `andere` with her own word. The database refuses a key that is not offered
 * (`profiles_drinks_known`, `profiles_hobbies_known`).
 */
export type Drink = string
export type Hobby = string

/**
 * Lieblings-Serien & Filme: none to ten (`public.screens`, set_screens()), each one a TMDB entry she
 * picked in the search or a title typed as it is.
 */
export const SCREENS_MAX = 10
export const SCREEN_TITLE_MAX = 120
/** Her own word for "Andere" (drink, hobby). */
export const OTHER_MAX = 40
export const EMOJIS_MAX = 3
/** Her Goodreads or READO name. */
export const GOODREADS_MAX = 40
/** The link to her profile there, when she gives that instead of a name. */
export const GOODREADS_LINK_MAX = 200
export const INSTAGRAM_MAX = 30
/** Her Beruf (`profiles.job`): free text, at most this long. */
export const JOB_MAX = 60
/** The city she would like to live in for a while (`profiles.dream_city`): free text, at most this long. */
export const DREAM_CITY_MAX = 60
/** Her sentence on the book she recommends (`recommended_books.note`). */
export const RECOMMEND_NOTE_MAX = 200
/** The recommended book's title and author (`recommended_books_title_len`, `_author_len`). */
export const RECOMMEND_TITLE_MAX = 200

// ----------------------------------------------------------------- the shapes

/** What a TMDB entry is: a film or a series (`screens.kind`). */
export type ScreenKind = 'movie' | 'tv'

/**
 * One of her Serien & Filme as it is shown. `kind`, `tmdbId` and `year` are null for a title typed as it is (or
 * kept from before TMDB); `cover` is the public URL of our stored copy of the poster, null while there is none
 * (`UiCover` draws the cloth).
 */
export type Screen = { title: string; kind: ScreenKind | null; tmdbId: number | null; year: number | null; cover: string | null }

/** A SuB-Leiche; `cover` is the public URL of our stored copy of its cover (null: none, draw the cloth). */
export type MoreBook = { title: string; author: string | null; cover?: string | null }

/**
 * The one book she would recommend to everyone (`recommended_books`): the cover is the public URL of our stored copy
 * (null: draw the cloth), `note` her sentence on why.
 */
export type RecommendedBook = {
  title: string
  author: string | null
  cover: string | null
  isbn: string | null
  blurb: string | null
  note: string | null
}

/** The public part: everyone who may see her profile sees it (the profile gate). */
export type MoreAboutMe = {
  /** Her Lieblings-Serien & Filme, in her order; empty when not given. */
  screens: Screen[]
  /** SuB-Leichen, the books lying unread too long (`books`, kind `sub`). */
  subBooks: MoreBook[]
  readingLanguage: ReadingLanguage | null
  drinks: Drink[]
  /** Her own word, exactly when `drinks` contains `andere`. */
  drinkOther: string | null
  emojis: string[]
  hobbies: Hobby[]
  hobbyOther: string | null
  /** Lese-Format, in the order the app lists them; empty when not given. */
  readingFormats: ReadingFormat[]
  /** Haustiere; `['none']` is „Keine“, empty is not given. */
  pets: Pet[]
  subRange: SubRange | null
  /** The exact SuB number, when she gave one (then `subRange` is its range). */
  subCount: number | null
  /** Her Auto-Buy-Autor:innen in her order; empty when not given. */
  autobuyAuthors: AutobuyAuthor[]
  /** The city she would like to live in for a while (`profiles.dream_city`), plain text; null when not given. */
  dreamCity: string | null
  /** The book she would recommend to everyone; null when not given. */
  recommend: RecommendedBook | null
}

/**
 * Her five external links: shown only to members she is connected with (and the Orga); `member_handles()`.
 * Every platform but Goodreads is a bare name (no @, no URL); Goodreads is the link to her profile (a legacy
 * name stays as it was and is shown as text).
 */
export type Handles = {
  /** The bare handle, lower case, no @ (`normaliseInstagram`). */
  instagram: string | null
  /** The link to her Goodreads profile as she gave it (a name links nowhere: `goodreadsLink`). */
  goodreads: string | null
  /** Her READO name, as typed (`normaliseReado`). */
  reado: string | null
  /** Her TikTok username, lower case (`normaliseTiktok`). */
  tiktok: string | null
  /** The slug of her Fable profile, lower case (`normaliseFable`): fable.co/fabler/<slug>. */
  fable: string | null
  /** Her Bookie name (`normaliseBookie`); an old row may hold a bookie.de link. */
  bookie: string | null
}

/** The six platforms in the order the profile lists them. */
export const PLATFORMS = ['goodreads', 'reado', 'fable', 'bookie', 'instagram', 'tiktok'] as const
export type Platform = (typeof PLATFORMS)[number]

export const NO_MORE: MoreAboutMe = {
  screens: [],
  subBooks: [],
  readingLanguage: null,
  drinks: [],
  drinkOther: null,
  emojis: [],
  hobbies: [],
  hobbyOther: null,
  readingFormats: [],
  pets: [],
  subRange: null,
  subCount: null,
  autobuyAuthors: [],
  dreamCity: null,
  recommend: null,
}

export const NO_HANDLES: Handles = { instagram: null, goodreads: null, reado: null, tiktok: null, fable: null, bookie: null }

/** Whether she told anything of it (empty fields simply do not show). */
export function hasMore(m: MoreAboutMe | null | undefined): boolean {
  if (!m) return false
  return (
    m.screens.length > 0 ||
    m.subBooks.length > 0 ||
    m.readingLanguage !== null ||
    m.drinks.length > 0 ||
    m.emojis.length > 0 ||
    m.hobbies.length > 0 ||
    m.readingFormats.length > 0 ||
    m.pets.length > 0 ||
    m.subRange !== null ||
    m.autobuyAuthors.length > 0 ||
    m.dreamCity !== null ||
    m.recommend !== null
  )
}

export function hasHandles(h: Handles | null | undefined): boolean {
  return !!h && PLATFORMS.some((platform) => !!h[platform])
}

/** The rows the database returns, as the app reads them. An unknown reading language is dropped. */
export function moreFromRow(
  row: {
    /** Her screens in order (member_profile, admin_member, the profile's embedded rows); `poster` is a path in the bucket `covers`. */
    screens?: Array<{ title: string; kind?: string | null; tmdb_id?: number | null; year?: number | null; poster?: string | null }> | null
    reading_language?: string | null
    drinks?: string[] | null
    drink_other?: string | null
    emojis?: string[] | null
    hobbies?: string[] | null
    hobby_other?: string | null
    reading_formats?: string[] | null
    pets?: string[] | null
    sub_range?: string | null
    sub_count?: number | null
    /** Her Auto-Buy-Autor:innen in order (member_profile, admin_member, the profile's embedded rows). */
    autobuy_authors?: Array<{ name: string; ol_key?: string | null; top_work?: string | null }> | null
    sub_books?: Array<{ title: string; author?: string | null; cover?: string | null }> | null
    dream_city?: string | null
    /** The recommended book (member_profile, the profile's embedded row); `cover` is a path in the bucket `covers`. */
    recommended_book?: {
      title: string
      author?: string | null
      cover?: string | null
      isbn?: string | null
      blurb?: string | null
      note?: string | null
    } | null
  },
  /** Turns a stored path into the URL the app shows (`coverPublicUrl`); without it covers read as null. */
  coverUrl: (path: string) => string = () => '',
): MoreAboutMe {
  const language = row.reading_language as ReadingLanguage | null | undefined
  const url = (path: string | null | undefined) => (path ? coverUrl(path) || null : null)
  return {
    screens: (row.screens ?? []).map((s) => ({
      title: s.title,
      kind: s.kind === 'movie' || s.kind === 'tv' ? s.kind : null,
      tmdbId: s.tmdb_id ?? null,
      year: s.year ?? null,
      cover: url(s.poster),
    })),
    subBooks: (row.sub_books ?? []).map((b) => ({ title: b.title, author: b.author ?? null, cover: url(b.cover) })),
    readingLanguage: language && READING_LANGUAGES.includes(language) ? language : null,
    drinks: row.drinks ?? [],
    drinkOther: row.drink_other ?? null,
    emojis: row.emojis ?? [],
    hobbies: row.hobbies ?? [],
    hobbyOther: row.hobby_other ?? null,
    readingFormats: READING_FORMATS.filter((key) => row.reading_formats?.includes(key)),
    pets: [...PETS, PET_NONE].filter((key): key is Pet => !!row.pets?.includes(key)),
    subRange: (SUB_RANGES as readonly string[]).includes(row.sub_range ?? '') ? (row.sub_range as SubRange) : null,
    subCount: row.sub_count ?? null,
    autobuyAuthors: (row.autobuy_authors ?? []).map((a) => ({ name: a.name, olKey: a.ol_key ?? null, topWork: a.top_work ?? null })),
    dreamCity: row.dream_city?.trim() || null,
    recommend: row.recommended_book?.title
      ? {
          title: row.recommended_book.title,
          author: row.recommended_book.author ?? null,
          cover: url(row.recommended_book.cover),
          isbn: row.recommended_book.isbn ?? null,
          blurb: row.recommended_book.blurb ?? null,
          note: row.recommended_book.note ?? null,
        }
      : null,
  }
}

// ------------------------------------------------------------------- emojis

/** A code point that starts an emoji: the same ranges as `public.emoji_base()`. */
function emojiBase(c: number): boolean {
  return (
    [169, 174, 8252, 8265, 8482, 8505, 9410, 10548, 10549, 12336, 12349, 12951, 12953].includes(c) ||
    (c >= 8596 && c <= 8618) ||
    (c >= 8986 && c <= 9215) ||
    (c >= 9642 && c <= 9726) ||
    (c >= 9728 && c <= 10175) ||
    (c >= 11013 && c <= 11093) ||
    (c >= 126976 && c <= 129791 && !(c >= 127462 && c <= 127487) && !(c >= 127995 && c <= 127999))
  )
}

const isModifier = (c: number) =>
  c === 0xfe0e || c === 0xfe0f || (c >= 127995 && c <= 127999) || (c >= 0xe0020 && c <= 0xe007f)
const isRegional = (c: number) => c >= 127462 && c <= 127487

/**
 * Whether `value` is exactly one emoji, by the database's rule
 * (`public.is_single_emoji`): a keycap, a flag, or pictographs joined by ZWJ,
 * each with optional variation selectors, a skin tone and tags.
 */
export function isSingleEmoji(value: string): boolean {
  if (!value) return false
  const cps = Array.from(value, (ch) => ch.codePointAt(0)!)
  if (cps.length > 16) return false
  const n = cps.length
  const first = cps[0]!
  if (n >= 2 && n <= 3 && ((first >= 48 && first <= 57) || first === 35 || first === 42) && cps[n - 1] === 0x20e3 && (n === 2 || cps[1] === 0xfe0f))
    return true
  if (n === 2 && isRegional(first) && isRegional(cps[1]!)) return true
  let i = 0
  for (;;) {
    if (!emojiBase(cps[i]!)) return false
    i++
    while (i < n && isModifier(cps[i]!)) i++
    if (i >= n) return true
    if (cps[i] !== 0x200d || i === n - 1) return false
    i++
  }
}

/** What she typed, as characters the way a person counts them (whitespace dropped). */
export function graphemes(input: string): string[] {
  const segmenter = new Intl.Segmenter('de', { granularity: 'grapheme' })
  return Array.from(segmenter.segment(input), (s) => s.segment).filter((g) => g.trim() !== '')
}

/**
 * Her emojis from the one field she types them into: up to three distinct
 * emojis, in order, or why not. A repeat is dropped quietly (she sees it once).
 */
export function parseEmojis(input: string): { emojis: string[]; problem: 'not_emoji' | 'too_many' | null } {
  const parts = graphemes(input)
  if (parts.some((g) => !isSingleEmoji(g))) return { emojis: [], problem: 'not_emoji' }
  const distinct = [...new Set(parts)]
  if (distinct.length > EMOJIS_MAX) return { emojis: [], problem: 'too_many' }
  return { emojis: distinct, problem: null }
}

// --------------------------------------------------------------- the handles

/**
 * Her Instagram as typed or pasted — "@Lena.Liest", "https://www.instagram.com/
 * lena.liest/?igsh=…" — as the bare lower-case handle (`public.normalise_instagram`).
 * `''` for blank (none), null when it is no handle.
 */
export function normaliseInstagram(input: string | null | undefined): string | null {
  let v = (input ?? '').trim().toLowerCase()
  if (v === '') return ''
  v = v.replace(/^(https?:\/\/)?(www\.|m\.)?(instagram\.com|instagr\.am)\//, '')
  v = v.replace(/[/?#].*$/, '')
  v = v.replace(/^@+/, '')
  if (!/^[a-z0-9._]{1,30}$/.test(v) || /^\.|\.$|\.\./.test(v)) return null
  return v
}

/** Where her handle leads in the profile view. */
export const instagramUrl = (handle: string) => `https://instagram.com/${encodeURIComponent(handle)}`

/**
 * What a pasted profile URL or "@name" becomes: the bare name. `''` for blank (none). The host part is cut
 * only when the URL is the platform's own, so a name that merely looks like a host stays whole.
 */
function bareName(input: string | null | undefined, host: RegExp, lower: boolean): string {
  let v = (input ?? '').trim()
  if (lower) v = v.toLowerCase()
  v = v.replace(host, '')
  v = v.replace(/[/?#].*$/, '')
  v = v.replace(/^@+/, '')
  return v
}

/**
 * Her TikTok as typed or pasted — "@Lena.Liest", "https://www.tiktok.com/@lena.liest?lang=de" — as the bare
 * lower-case username (`public.normalise_tiktok`). `''` for blank, null when it is no username: 2–24 of a–z,
 * 0–9, "_" and ".", the last one no ".". Source: TikTok Support, "Changing your username"
 * (https://support.tiktok.com/en/getting-started/setting-up-your-profile/changing-your-username).
 */
export function normaliseTiktok(input: string | null | undefined): string | null {
  const v = bareName(input, /^(https?:\/\/)?(www\.|m\.|vm\.)?tiktok\.com\//, true)
  if (v === '') return ''
  return /^[a-z0-9._]{2,24}$/.test(v) && !v.endsWith('.') ? v : null
}

/**
 * Her Fable as pasted — "https://fable.co/fabler/nela-138806641854?referralID=x" — or as the bare slug, as the
 * lower-case slug (`public.normalise_fable`). `''` for blank, null when it is no profile slug. Fable has no user
 * names: a profile lives at fable.co/fabler/<display name>-<numeric id> (the links members share on r/FableApp),
 * so a slug is a name, a "-" and 6 to 20 digits.
 */
export function normaliseFable(input: string | null | undefined): string | null {
  const v = bareName(input, /^(https?:\/\/)?(www\.)?fable\.co\/fabler\//, true)
  if (v === '') return ''
  return /^[a-z0-9_-]{1,70}-[0-9]{6,20}$/.test(v) ? v : null
}

/**
 * Her Bookie as typed or pasted — "anna96", "@anna96", "https://links.bookietheapp.de/profile/anna96" — as the
 * bare name, case as typed (`public.normalise_bookie`). `''` for blank, null when it is no name: 1–40 of letters,
 * digits, ".", "_" and "-". An old bookie.de link (1.10.0 stored those) stays a link: https:// added, fragment
 * cut, at most 200 characters.
 */
export function normaliseBookie(input: string | null | undefined): string | null {
  const typed = (input ?? '').trim()
  if (typed === '') return ''
  const old = typed.replace(/#.*$/, '').replace(/^(https?:\/\/)?/i, 'https://')
  if (old.length <= 200 && /^https:\/\/([a-z0-9-]+\.)*bookie\.de\/[^/?#\s]\S*$/i.test(old)) return old
  const v = bareName(typed, /^(https?:\/\/)?(www\.)?links\.bookietheapp\.de\/profile\//i, false)
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(v) || /^(www\.)?(links\.bookietheapp|bookie)\.de$/i.test(v)) return null
  return v
}

/**
 * Her READO name as typed or pasted — "@lena_liest", "https://reado.app/de/profile/Lena_Liest" — as the bare name,
 * case as typed (`public.normalise_reado`). `''` for blank, null when it is no name. READO publishes no rule;
 * its public profiles (reado.app/de/profile/<name>) show letters, digits, "_" and ".", so the check is the
 * generous one: 1–40 of letters, digits, ".", "_" and "-".
 */
export function normaliseReado(input: string | null | undefined): string | null {
  const v = bareName(input, /^(https?:\/\/)?(www\.|m\.)?reado\.app\/([a-z]{2}\/)?profile\//i, false)
  if (v === '') return ''
  return /^[A-Za-z0-9._-]{1,40}$/.test(v) && !/^(www\.|m\.)?reado\.app$/i.test(v) ? v : null
}

/** Whether a value is meant as a READO link: it starts with http(s):// or with the host (then it must name a profile). */
const READO_START = /^(https?:\/\/)?(www\.|m\.)?reado\.app(\/|$)/i
export const isReadoLink = (value: string) => READO_START.test(value.trim())

/** Where each platform's profile lives (`platformUrl`). */
const PROFILE_URL: Record<Exclude<Platform, 'goodreads'>, (name: string) => string> = {
  instagram: instagramUrl,
  reado: (name) => `https://reado.app/de/profile/${encodeURIComponent(name)}`,
  tiktok: (name) => `https://www.tiktok.com/@${encodeURIComponent(name)}`,
  fable: (slug) => `https://fable.co/fabler/${encodeURIComponent(slug)}`,
  // An old row may still hold a bookie.de link: that leads where it says.
  bookie: (v) => (/^https?:\/\//i.test(v) ? v : `https://links.bookietheapp.de/profile/${encodeURIComponent(v)}`),
}

/**
 * The address a stored value leads to: the platform's profile page for a name, the link itself for Goodreads
 * (https:// added when she left it out). Null for what leads nowhere: a Goodreads *name* (a profile URL carries
 * a numeric id, so none is made from a name) or a blank.
 */
export function platformUrl(platform: Platform, value: string | null | undefined): string | null {
  const v = (value ?? '').trim()
  if (v === '') return null
  if (platform === 'goodreads') return goodreadsLink(v)?.href ?? null
  return PROFILE_URL[platform](v)
}

// Goodreads: the link to her profile (a Goodreads profile URL carries a numeric id, so no link is ever made from
// a name; a legacy name stays as it was, shown as text). The same rules as `public.goodreads_problem()`; a
// reado.app link is meant as a link and refused here (it belongs to READO).
const LINK_START = /^https?:\/\//i
const HOST_START = /^(www\.|m\.)?(goodreads\.com|reado\.app)(\/|$)/i
const LINK_SHAPE = /^(https?:\/\/)?(www\.|m\.)?goodreads\.com(\/\S*)?$/i

/** Whether what she gave is meant as a link (http(s):// or the host itself at the start), not a name. */
const meantAsLink = (value: string) => LINK_START.test(value) || HOST_START.test(value)

/**
 * What is wrong with her Goodreads entry (trimmed), or null: a link must lead to goodreads.com and be at most
 * 200 characters, a (legacy) name at most 40. Blank is fine (none).
 */
export function goodreadsProblem(input: string | null | undefined): 'goodreads_too_long' | 'goodreads_link_invalid' | null {
  const value = (input ?? '').trim()
  if (meantAsLink(value)) return value.length <= GOODREADS_LINK_MAX && LINK_SHAPE.test(value) ? null : 'goodreads_link_invalid'
  return value.length > GOODREADS_MAX ? 'goodreads_too_long' : null
}

/**
 * Her entry as the profile shows it: a link to her Goodreads profile (opened in a new tab) with its visible text
 * short (her name from a vanity URL goodreads.com/<name>, else "Goodreads"), or null when it is a name (shown
 * as text).
 */
export function goodreadsLink(input: string | null | undefined): { href: string; site: 'Goodreads'; name: string | null } | null {
  const value = (input ?? '').trim()
  if (!meantAsLink(value) || goodreadsProblem(value)) return null
  let url: URL
  try {
    url = new URL(LINK_START.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
  // Goodreads' /user/show/<id>-<slug> names nobody readably; its vanity URL (goodreads.com/<name>) does.
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part)
    } catch {
      return part
    }
  })
  const name = parts.length === 1 && !/^(user|author|book|review|list|group)s?$/i.test(parts[0]!) ? parts[0]! : null
  return { href: url.href, site: 'Goodreads', name: name && name.length <= GOODREADS_MAX ? name : null }
}
