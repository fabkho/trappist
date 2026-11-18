import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  compareVersions,
  isVersion,
  noteDate,
  parseNote,
  releaseNotes,
  whatsNewOnStart,
  WHATS_NEW_KEY,
  type Release,
} from '../app/utils/whatsNew'
import { isKnownArt, WHATS_NEW_ART } from '../app/utils/whatsNewArt'

// Was ist neu (README, "Releases"): which note a build embeds, and when a device opens it by
// itself. Pure rules, no stack. The last block reads the real note files.

const note = (version: string, date = '2026-10-08') => `---\ndate: ${date}\n---\n- Erstens ${version}\n- Zweitens\n`

describe('parseNote', () => {
  it('reads the date and the bullets, and ignores everything else', () => {
    const raw = ['---', 'date: 2026-10-08', '---', '', '# Titel', 'Ein Satz davor.', '- Eins', '* Zwei  ', '', '- Drei'].join('\n')
    expect(parseNote('1.2.0', raw)).toEqual({ version: '1.2.0', date: '2026-10-08', items: ['Eins', 'Zwei', 'Drei'] })
  })

  it('takes a note without a front block (no date)', () => {
    expect(parseNote('1.2.0', '- Nur ein Punkt\r\n')).toEqual({ version: '1.2.0', date: '', items: ['Nur ein Punkt'] })
  })

  it('is no note without a bullet, or for a name that is no version', () => {
    expect(parseNote('1.2.0', '---\ndate: 2026-10-08\n---\nNur Text\n')).toBeNull()
    expect(parseNote('v1.2', '- Eins')).toBeNull()
  })
})

describe('compareVersions', () => {
  it('compares numbers, not text', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0)
    expect(compareVersions('1.2.0', '1.2.1')).toBeLessThan(0)
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0)
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0)
  })

  it('counts what is no version as 0.0.0', () => {
    expect(isVersion('1.2.0')).toBe(true)
    expect(isVersion('1.2')).toBe(false)
    expect(compareVersions('nonsense', '0.0.1')).toBeLessThan(0)
  })
})

describe('releaseNotes', () => {
  const files = { '1.1.0.md': note('1.1.0', '2026-10-01'), '1.2.0.md': note('1.2.0'), '1.3.0.md': note('1.3.0', '2026-11-01') }

  it('embeds the note of the build’s version', () => {
    const release = releaseNotes('1.2.0\n', files)
    expect(release.version).toBe('1.2.0')
    expect(release.notes).toMatchObject({ version: '1.2.0', date: '2026-10-08', items: ['Erstens 1.2.0', 'Zweitens'] })
  })

  it('falls back to the newest older note when this version has none, and never to a newer one', () => {
    expect(releaseNotes('1.2.1', files).notes?.version).toBe('1.2.0')
    expect(releaseNotes('1.0.5', files).notes).toBeNull()
  })

  // The notes are the *running* build's own (`appConfig.release`, embedded at build time by nuxt.config.ts
  // from `version.txt` and `app/content/whats-new/`), so a device running an older build cannot be shown a
  // newer version's notes — it does not carry them. That is what makes "the announcement only after the new
  // version is installed" true without any extra bookkeeping (owner, 2026-11-18): a deploy that merely sits on
  // the server changes nothing here, and nothing is fetched at runtime.
  it('only ever the version this build carries: an older build cannot show a newer version’s notes', () => {
    // A build that predates the release the server deploys: its own version is older and it already saw it.
    expect(releaseNotes('1.2.0', files).notes?.version).toBe('1.2.0')
    expect(releaseNotes('1.2.0', files).notes?.version).not.toBe('1.3.0')
    expect(whatsNewOnStart('1.2.0', releaseNotes('1.2.0', files))).toEqual({ show: false, remember: false })
    // Only a device that saw an older version, now running the build that carries a note of exactly this
    // version, opens one by itself.
    expect(whatsNewOnStart('1.1.0', releaseNotes('1.2.0', files))).toEqual({ show: true, remember: true })
  })

  it('has no release without a version file, and a release without notes', () => {
    expect(releaseNotes('', files)).toEqual({ version: '', notes: null })
    expect(releaseNotes('1.2.0', {})).toEqual({ version: '1.2.0', notes: null })
  })
})

describe('whatsNewOnStart', () => {
  const release = (version: string, noteVersion: string | null): Release => ({
    version,
    notes: noteVersion ? { version: noteVersion, date: '', items: ['x'] } : null,
  })

  it('opens the note by itself on a device that saw an older release, and remembers', () => {
    expect(whatsNewOnStart('1.1.0', release('1.2.0', '1.2.0'))).toEqual({ show: true, remember: true })
  })

  it('starts counting quietly on a first start', () => {
    expect(whatsNewOnStart(null, release('1.2.0', '1.2.0'))).toEqual({ show: false, remember: true })
    expect(whatsNewOnStart('garbage', release('1.2.0', '1.2.0'))).toEqual({ show: false, remember: true })
  })

  it('stays quiet when this version was seen already', () => {
    expect(whatsNewOnStart('1.2.0', release('1.2.0', '1.2.0'))).toEqual({ show: false, remember: false })
  })

  it('does not open an older note on its own after an update without a note, but remembers the version', () => {
    expect(whatsNewOnStart('1.2.0', release('1.2.1', '1.2.0'))).toEqual({ show: false, remember: true })
    expect(whatsNewOnStart('1.2.0', release('1.2.1', null))).toEqual({ show: false, remember: true })
  })

  it('keeps a newer number after a rollback and does nothing without a version', () => {
    expect(whatsNewOnStart('1.3.0', release('1.2.0', '1.2.0'))).toEqual({ show: false, remember: false })
    expect(whatsNewOnStart('1.1.0', release('', null))).toEqual({ show: false, remember: false })
  })

  it('keeps its number under the key of the app', () => {
    expect(WHATS_NEW_KEY).toBe('bookretreats.whatsNew')
  })
})

describe('noteDate', () => {
  it('writes the day in German', () => {
    expect(noteDate('2026-10-08')).toBe('8. Oktober 2026')
    expect(noteDate('')).toBe('')
    expect(noteDate('08.10.2026')).toBe('')
  })
})

// The richer form (r10-whats-new-rich, docs/plans/whats-new-rich.md): a line under a bullet — `title:`
// or `art:` — decorates that bullet. The bullet and its sentence are untouched, which is what makes the
// form backwards compatible: a reader that knows no keys (an older build, a native port, the flat list)
// reads exactly the note it always read.
describe('parseNote, the richer form', () => {
  const rich = [
    '---',
    'date: 2026-10-14',
    '---',
    '- Erstens.',
    '  title: Eins',
    '  art: chat-reply',
    '',
    '- Zweitens.',
    '  art: feed-comments',
    '- Drittens.',
  ].join('\n')

  it('reads the keys under a bullet, and a bullet without them stays plain', () => {
    expect(parseNote('1.2.0', rich)).toEqual({
      version: '1.2.0',
      date: '2026-10-14',
      items: ['Erstens.', 'Zweitens.', 'Drittens.'],
      blocks: [
        { text: 'Erstens.', title: 'Eins', art: 'chat-reply' },
        { text: 'Zweitens.', title: '', art: 'feed-comments' },
        { text: 'Drittens.', title: '', art: '' },
      ],
    })
  })

  it('has no blocks at all for a plain bullet list, so an old note is the same note', () => {
    expect(parseNote('1.2.0', '- Eins\n- Zwei')).toEqual({ version: '1.2.0', date: '', items: ['Eins', 'Zwei'] })
    expect(parseNote('1.2.0', note('1.2.0'))).not.toHaveProperty('blocks')
  })

  it('ignores a key it does not know, a repeated one, a line with no bullet above it, and a bullet of its own', () => {
    const raw = [
      'title: Kein Punkt darüber',
      '- Eins.',
      '  untertitel: Zweitens',
      '  title: Erster Titel',
      '  title: Zweiter Titel',
      '  - Ein Punkt in einem Punkt',
      '  art:',
      '  action: Nicht gebaut (Option C der Notiz)',
    ].join('\n')
    expect(parseNote('1.2.0', raw)).toEqual({
      version: '1.2.0',
      date: '',
      items: ['Eins.'],
      blocks: [{ text: 'Eins.', title: 'Erster Titel', art: '' }],
    })
    // A key with nothing after it is no key, and an empty one never turns a note rich.
    expect(parseNote('1.2.0', '- Eins.\n  art:  \n')).toEqual({ version: '1.2.0', date: '', items: ['Eins.'] })
  })
})

describe('the pictures a note may ask for', () => {
  it('are the ones this build draws, and nothing else is one', () => {
    expect(WHATS_NEW_ART.length).toBeGreaterThan(0)
    for (const name of WHATS_NEW_ART) expect(isKnownArt(name)).toBe(true)
    expect(isKnownArt('chat-replys')).toBe(false)
    expect(isKnownArt('')).toBe(false)
    expect(isKnownArt('Chat-Reply')).toBe(false)
  })
})

describe('the notes in app/content/whats-new', () => {
  const dir = new URL('../app/content/whats-new/', import.meta.url)
  const files = readdirSync(dir).filter((name) => name !== 'README.md')

  it('are named after a version and read as a note with a date', () => {
    expect(files.length).toBeGreaterThan(0)
    for (const name of files) {
      expect(name).toMatch(/^\d+\.\d+\.\d+\.md$/)
      const parsed = parseNote(name.replace(/\.md$/, ''), readFileSync(new URL(name, dir), 'utf8'))
      expect(parsed, name).not.toBeNull()
      expect(parsed!.date, name).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(parsed!.items.length, name).toBeLessThanOrEqual(8)
    }
  })

  it('are for members: no code, links, hashes or the word Match', () => {
    for (const name of files) {
      for (const item of parseNote(name.replace(/\.md$/, ''), readFileSync(new URL(name, dir), 'utf8'))!.items) {
        expect(item, name).not.toMatch(/`|https?:|\[[^\]]*\]\(|\b[0-9a-f]{7,}\b|\bmatch/i)
      }
    }
  })

  it('name only pictures this build draws, so a typo cannot quietly lose one', () => {
    for (const name of files) {
      const parsed = parseNote(name.replace(/\.md$/, ''), readFileSync(new URL(name, dir), 'utf8'))!
      // The sheet draws by index: the blocks are the bullets, one for one and in the same order.
      expect(parsed.blocks?.length ?? 0, name).toBe(parsed.blocks ? parsed.items.length : 0)
      for (const block of parsed.blocks ?? []) {
        expect(block.text, name).toBeTruthy()
        if (block.art) expect(isKnownArt(block.art), `${name}: art: ${block.art}`).toBe(true)
      }
    }
  })

  it('include 1.2.0, and a build of its patch release opens that note from Einstellungen', () => {
    const raw = Object.fromEntries(files.map((n) => [n, readFileSync(new URL(n, dir), 'utf8')]))
    expect(releaseNotes('1.2.0', raw).notes?.version).toBe('1.2.0')
    expect(releaseNotes('1.2.1', raw).notes?.version).toBe('1.2.0')
  })
})
