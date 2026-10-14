// Was ist neu (README, "Releases"): the notes members read are written by hand, in German, one
// file per release in `app/content/whats-new/<version>.md` (README there). The build reads
// `version.txt` and embeds the note of that version (nuxt.config.ts, appConfig.release). Plain
// TypeScript, run by the Nuxt config at build time, by the app and by Vitest.

/** What this device keeps in localStorage: the last version whose notes it has had the chance to see. */
export const WHATS_NEW_KEY = 'bookretreats.whatsNew'

/**
 * One bullet of a note, with what the richer form adds under it (r10-whats-new-rich): a `title:` heading
 * and an `art:` picture from the app's own set (utils/whatsNewArt.ts). A bullet without either is plain,
 * and so is every note written before this form: `title` and `art` are '' then. A third line — the label
 * of a picture one could try right there — is sketched in `docs/plans/whats-new-rich.md` (Option D) and
 * deliberately not built: a picture is for what a member has to see, and a thing to press is one more
 * button in a sheet that is read once.
 */
export interface WhatsNewItem {
  /** The bullet's own sentence: what the plain list shows, and what every reader that knows no keys sees. */
  text: string
  /** `title:` on a line under the bullet: the item's heading. '' when the file has none. */
  title: string
  /** `art:` under the bullet: which picture to draw for it, by name (`whatsNewArt.ts`). '' when none. */
  art: string
}

export interface WhatsNewNote {
  /** The release the note describes (the file's name). */
  version: string
  /** `YYYY-MM-DD`, or '' when the file has none. */
  date: string
  items: string[]
  /**
   * The same sentences as `items`, in the same order, each with what its `title:` / `art:` lines add.
   * Only present when at least one bullet carries one of the two: a note that is a plain bullet list has
   * none, so every older reader (and every note written before this form) is untouched.
   */
  blocks?: WhatsNewItem[]
}

export interface Release {
  /** The build's version (`version.txt`), '' when there is none. */
  version: string
  /** The note of this version, else the newest older one, else null. */
  notes: WhatsNewNote | null
}

const VERSION = /^\d+\.\d+\.\d+$/

export const isVersion = (value: string) => VERSION.test(value)

/** <0, 0, >0 like a sort comparator; anything that is not `x.y.z` counts as 0.0.0. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => (isVersion(v) ? v.split('.').map(Number) : [0, 0, 0])
  const [pa, pb] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) {
    const diff = pa[i]! - pb[i]!
    if (diff !== 0) return diff
  }
  return 0
}

/** The lines the richer form knows, indented under a bullet (`  title: Eins`, `  art: feed-comments`). */
const RICH_KEY = /^[ \t]+(title|art):[ \t]*(\S.*?)[ \t]*$/
type RichKey = 'title' | 'art'

/** Whether this bullet says anything the flat list cannot (`blocks` is left out when none does). */
const isRich = (item: WhatsNewItem) => Boolean(item.title || item.art)

/**
 * One note file: an optional `---` block with `date: YYYY-MM-DD`, then the bullets (`- ` or `* `).
 * Everything else (a heading, an intro line) is not shown. A file without a bullet is no note.
 *
 * The richer form (r10-whats-new-rich, docs/plans/whats-new-rich.md): a line *under* a bullet may be
 * `title: …` or `art: …`; the bullet keeps its sentence, and the sentence, the heading and the picture
 * together are one item of the sheet. Nothing else changes — a reader that knows no keys (an older
 * build, a native port, the flat list) skips those lines exactly as it always did, and the note files
 * of the past are untouched. An indented line that is not one of the two is ignored, and so is one that
 * has no bullet above it: the richer form only ever decorates a bullet that is already there.
 */
export function parseNote(version: string, raw: string): WhatsNewNote | null {
  if (!isVersion(version)) return null
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  let date = ''
  let body = lines
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---')
    if (end > 0) {
      for (const line of lines.slice(1, end)) {
        const match = /^date:\s*(\d{4}-\d{2}-\d{2})\s*$/.exec(line.trim())
        if (match) date = match[1]!
      }
      body = lines.slice(end + 1)
    }
  }
  const items: string[] = []
  const blocks: WhatsNewItem[] = []
  for (const line of body) {
    const bullet = /^[*-]\s+(.+?)\s*$/.exec(line)
    if (bullet) {
      items.push(bullet[1]!)
      blocks.push({ text: bullet[1]!, title: '', art: '' })
      continue
    }
    const key = RICH_KEY.exec(line)
    const item = blocks[blocks.length - 1]
    // The bullet's own key wins: a second `title:` under the same bullet is not read, and neither is a
    // key of a bullet that has not been written yet.
    if (key && item && !item[key[1] as RichKey]) item[key[1] as RichKey] = key[2]!
  }
  if (!items.length) return null
  return blocks.some(isRich) ? { version, date, items, blocks } : { version, date, items }
}

/**
 * The release a build is: its version and the notes to show for it. `files` maps a file name
 * (`1.2.0.md`) to its text. The note of exactly this version wins; without one, the newest note
 * of an older version stands in (the Settings line opens it; nothing opens by itself). Notes of
 * versions not released yet are ignored.
 */
export function releaseNotes(versionFile: string, files: Record<string, string>): Release {
  const version = versionFile.trim()
  if (!isVersion(version)) return { version: '', notes: null }
  const notes = Object.entries(files)
    .map(([name, raw]) => parseNote(name.replace(/\.md$/, ''), raw))
    .filter((note): note is WhatsNewNote => note !== null && compareVersions(note.version, version) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
  return { version, notes: notes[0] ?? null }
}

/**
 * What this device does at the start of the signed-in app, given the version it last saw
 * (null: none yet). `show`: open the sheet by itself, only for a note of exactly this version on a
 * device that has seen an older release. `remember`: write this version down. A device that never
 * saw one (first start, or older than this feature) starts counting quietly; a device that saw a
 * newer one (a rollback) keeps its number.
 */
export function whatsNewOnStart(seen: string | null, release: Release): { show: boolean; remember: boolean } {
  if (!release.version) return { show: false, remember: false }
  if (seen === null || !isVersion(seen)) return { show: false, remember: true }
  const older = compareVersions(seen, release.version) < 0
  return { show: older && release.notes?.version === release.version, remember: older }
}

/** "8. Oktober 2026" for a `YYYY-MM-DD`; '' for anything else. */
export function noteDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return ''
  const [, y, m, d] = match.map(Number)
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y!, m! - 1, d!)),
  )
}
