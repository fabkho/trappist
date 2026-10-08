// Was ist neu (README, "Releases"): the notes members read are written by hand, in German, one
// file per release in `app/content/whats-new/<version>.md` (README there). The build reads
// `version.txt` and embeds the note of that version (nuxt.config.ts, appConfig.release). Plain
// TypeScript, run by the Nuxt config at build time, by the app and by Vitest.

/** What this device keeps in localStorage: the last version whose notes it has had the chance to see. */
export const WHATS_NEW_KEY = 'bookretreats.whatsNew'

export interface WhatsNewNote {
  /** The release the note describes (the file's name). */
  version: string
  /** `YYYY-MM-DD`, or '' when the file has none. */
  date: string
  items: string[]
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

/**
 * One note file: an optional `---` block with `date: YYYY-MM-DD`, then the bullets (`- ` or `* `).
 * Everything else (a heading, an intro line) is not shown. A file without a bullet is no note.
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
  for (const line of body) {
    const bullet = /^[*-]\s+(.+?)\s*$/.exec(line)
    if (bullet) items.push(bullet[1]!)
  }
  return items.length ? { version, date, items } : null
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
