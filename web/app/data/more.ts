/**
 * "Mehr über dich" (SPEC.md §4.2): the optional profile fields, stored
 * structured so a later matching feature can compare profiles field by field.
 * The keys live here, in one place, and nowhere else in the app; the database
 * checks the same lists (`profiles_drinks_known`, `profiles_hobbies_known`,
 * supabase/migrations/20270105120000_profile_more.sql). Their German labels are
 * copy (`app/copy/more.ts`, typed against these keys).
 *
 * Framework-free like the rest of `app/data/`, so Vitest drives it in Node.
 */

// ------------------------------------------------------------------ the keys

/** Lesesprache: exactly one. */
export const READING_LANGUAGES = ['de', 'en', 'mixed'] as const
export type ReadingLanguage = (typeof READING_LANGUAGES)[number]

/** Drink der Wahl: up to three suggestions, "andere" with her own word. */
export const DRINKS = ['kaffee', 'matcha', 'tee', 'red-bull', 'andere'] as const
export type Drink = (typeof DRINKS)[number]
export const DRINKS_MAX = 3

/** Hobbys: up to five suggestions, "andere" with her own word. */
export const HOBBIES = [
  'laufen',
  'yoga',
  'wandern',
  'radfahren',
  'schwimmen',
  'kochen',
  'backen',
  'reisen',
  'handarbeit',
  'musik',
  'fotografie',
  'garten',
  'malen',
  'tanzen',
  'andere',
] as const
export type Hobby = (typeof HOBBIES)[number]
export const HOBBIES_MAX = 5

/** Top 3 Serien & Filme: titles only. */
export const SCREENS_MAX = 3
export const SCREEN_TITLE_MAX = 120
/** Her own word for "Andere" (drink, hobby). */
export const OTHER_MAX = 40
export const EMOJIS_MAX = 3
/** Her Goodreads or READO name. */
export const GOODREADS_MAX = 40
/** The link to her profile there, when she gives that instead of a name. */
export const GOODREADS_LINK_MAX = 200
export const INSTAGRAM_MAX = 30

// ----------------------------------------------------------------- the shapes

/** A SuB-Leiche; `cover` is the public URL of our stored copy of its cover (null: none, draw the cloth). */
export type MoreBook = { title: string; author: string | null; cover?: string | null }

/** The public part: everyone who may see her profile sees it (the profile gate). */
export type MoreAboutMe = {
  /** Top 3 Serien & Filme, in her order; empty when not given. */
  screens: string[]
  /**
   * The poster of each title in `screens`, same order and length: the public URL of our stored copy, or null
   * while there is none (a title is looked up when she saves it; `UiCover` draws the cloth until then).
   */
  screenCovers: (string | null)[]
  /** SuB-Leichen, the books lying unread too long (`books`, kind `sub`). */
  subBooks: MoreBook[]
  readingLanguage: ReadingLanguage | null
  drinks: Drink[]
  /** Her own word, exactly when `drinks` contains `andere`. */
  drinkOther: string | null
  emojis: string[]
  hobbies: Hobby[]
  hobbyOther: string | null
}

/** Shown only to members she is connected with (and the Orga); `member_handles()`. */
export type Handles = {
  /** The bare handle, lower case, no @ (`normaliseInstagram`). */
  instagram: string | null
  /** Her Goodreads or READO name, as she wrote it. */
  goodreads: string | null
}

export const NO_MORE: MoreAboutMe = {
  screens: [],
  screenCovers: [],
  subBooks: [],
  readingLanguage: null,
  drinks: [],
  drinkOther: null,
  emojis: [],
  hobbies: [],
  hobbyOther: null,
}

export const NO_HANDLES: Handles = { instagram: null, goodreads: null }

/** Whether she told anything of it (empty fields simply do not show). */
export function hasMore(m: MoreAboutMe | null | undefined): boolean {
  if (!m) return false
  return (
    m.screens.length > 0 ||
    m.subBooks.length > 0 ||
    m.readingLanguage !== null ||
    m.drinks.length > 0 ||
    m.emojis.length > 0 ||
    m.hobbies.length > 0
  )
}

export function hasHandles(h: Handles | null | undefined): boolean {
  return !!h && (!!h.instagram || !!h.goodreads)
}

/** The rows the database returns, as the app reads them. Unknown keys are dropped. */
export function moreFromRow(
  row: {
    top_screens?: string[] | null
    /** Poster paths in the bucket `covers`, one per title (member_profile, screen_covers()). */
    top_screen_covers?: (string | null)[] | null
    reading_language?: string | null
    drinks?: string[] | null
    drink_other?: string | null
    emojis?: string[] | null
    hobbies?: string[] | null
    hobby_other?: string | null
    sub_books?: Array<{ title: string; author?: string | null; cover?: string | null }> | null
  },
  /** Turns a stored path into the URL the app shows (`coverPublicUrl`); without it covers read as null. */
  coverUrl: (path: string) => string = () => '',
): MoreAboutMe {
  const language = row.reading_language as ReadingLanguage | null | undefined
  const screens = row.top_screens ?? []
  const url = (path: string | null | undefined) => (path ? coverUrl(path) || null : null)
  return {
    screens,
    screenCovers: screens.map((_, i) => url(row.top_screen_covers?.[i])),
    subBooks: (row.sub_books ?? []).map((b) => ({ title: b.title, author: b.author ?? null, cover: url(b.cover) })),
    readingLanguage: language && READING_LANGUAGES.includes(language) ? language : null,
    drinks: (row.drinks ?? []).filter((d): d is Drink => (DRINKS as readonly string[]).includes(d)),
    drinkOther: row.drink_other ?? null,
    emojis: row.emojis ?? [],
    hobbies: (row.hobbies ?? []).filter((h): h is Hobby => (HOBBIES as readonly string[]).includes(h)),
    hobbyOther: row.hobby_other ?? null,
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

// Goodreads or READO: her name there, or the link to her profile (a Goodreads profile URL carries a numeric id,
// so no link is ever made from a name). The same rules as `public.goodreads_problem()`.
const LINK_START = /^https?:\/\//i
const HOST_START = /^(www\.|m\.)?(goodreads\.com|reado\.app)(\/|$)/i
const LINK_SHAPE = /^(https?:\/\/)?(www\.|m\.)?(goodreads\.com|reado\.app)(\/\S*)?$/i

/** Whether what she gave is meant as a link (http(s):// or the host itself at the start), not a name. */
const meantAsLink = (value: string) => LINK_START.test(value) || HOST_START.test(value)

/**
 * What is wrong with her Goodreads/READO entry (trimmed), or null: a link must lead to Goodreads or READO
 * and be at most 200 characters, a name at most 40. Blank is fine (none).
 */
export function goodreadsProblem(input: string | null | undefined): 'goodreads_too_long' | 'goodreads_link_invalid' | null {
  const value = (input ?? '').trim()
  if (meantAsLink(value)) return value.length <= GOODREADS_LINK_MAX && LINK_SHAPE.test(value) ? null : 'goodreads_link_invalid'
  return value.length > GOODREADS_MAX ? 'goodreads_too_long' : null
}

/**
 * Her entry as the profile shows it: a link to her profile there (opened in a new tab), its visible text short
 * (her name from a READO link, else "Goodreads" or "READO"), or null when it is a name (shown as text).
 */
export function goodreadsLink(input: string | null | undefined): { href: string; site: 'Goodreads' | 'READO'; name: string | null } | null {
  const value = (input ?? '').trim()
  if (!meantAsLink(value) || goodreadsProblem(value)) return null
  let url: URL
  try {
    url = new URL(LINK_START.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
  const site = url.hostname.toLowerCase().endsWith('reado.app') ? 'READO' : 'Goodreads'
  // READO: reado.app/de/profile/<name>. Goodreads' /user/show/<id>-<slug> names nobody readably; its vanity
  // URL (goodreads.com/<name>) does.
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part)
    } catch {
      return part
    }
  })
  let name: string | null = null
  if (site === 'READO') {
    const at = parts.indexOf('profile')
    name = at >= 0 ? (parts[at + 1] ?? null) : null
  } else if (parts.length === 1 && !/^(user|author|book|review|list|group)s?$/i.test(parts[0]!)) {
    name = parts[0]!
  }
  return { href: url.href, site, name: name && name.length <= GOODREADS_MAX ? name : null }
}
