import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_THEME,
  THEMES,
  THEME_KEY,
  applyTheme,
  parseTheme,
  readTheme,
  themeBootScript,
  writeTheme,
} from '@/utils/theme'

/**
 * The colour theme (port-plan step 2): Papier by default, Blau on the switch in
 * Mein Profil, kept on this device and on the page before the first paint.
 * No stack needed; plain functions.
 */
const COLORS = { papier: '#f4f0e9', blau: '#f7f9fc' }

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

/** <html> and the theme-color tag of the static page. */
function fakeDocument() {
  const html = new Map<string, string>()
  const tag = new Map([['content', COLORS.papier]])
  return {
    html,
    color: () => tag.get('content'),
    documentElement: { setAttribute: (name: string, value: string) => void html.set(name, value) },
    querySelectorAll: () => [{ setAttribute: (name: string, value: string) => void tag.set(name, value) }],
  }
}

describe('the theme', () => {
  it('is one the tokens define, Papier first', () => {
    const tokens = JSON.parse(readFileSync(fileURLToPath(new URL('../../design/tokens.json', import.meta.url)), 'utf8'))
    expect(Object.keys(tokens.color.surface.$value)).toEqual([...THEMES])
    expect(DEFAULT_THEME).toBe('papier')
  })

  it('reads anything unknown as Papier', () => {
    expect(parseTheme('blau')).toBe('blau')
    expect(parseTheme('papier')).toBe('papier')
    expect(parseTheme('dark')).toBe('papier')
    expect(parseTheme('')).toBe('papier')
    expect(parseTheme(null)).toBe('papier')
  })

  it('is kept on this device under its own key', () => {
    const storage = memoryStorage()
    expect(readTheme(storage)).toBe('papier')
    writeTheme(storage, 'blau')
    expect(storage.items.get(THEME_KEY)).toBe('blau')
    expect(THEME_KEY).toBe('bookretreats.theme')
    expect(readTheme(storage)).toBe('blau')
  })

  it('falls back to Papier, and still switches, when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readTheme(blocked)).toBe('papier')
    expect(() => writeTheme(blocked, 'blau')).not.toThrow()
  })

  it('puts the theme on <html> and the browser chrome', () => {
    const doc = fakeDocument()
    applyTheme(doc, 'blau', COLORS)
    expect(doc.html.get('data-theme')).toBe('blau')
    expect(doc.color()).toBe(COLORS.blau)
    applyTheme(doc, 'papier', COLORS)
    expect(doc.html.get('data-theme')).toBe('papier')
    expect(doc.color()).toBe(COLORS.papier)
  })
})

describe('the script before the first paint', () => {
  /** Runs the inline script against a stored value; what lands on <html>. */
  function boot(stored: string | null | 'throws') {
    const doc = fakeDocument()
    const localStorage = {
      getItem: () => {
        if (stored === 'throws') throw new Error('blocked')
        return stored
      },
    }
    runInNewContext(themeBootScript(), { document: doc, localStorage })
    return doc.html.get('data-theme')
  }

  it('does what readTheme does', () => {
    for (const stored of ['blau', 'papier', 'dark', '', null] as const) {
      expect(boot(stored), String(stored)).toBe(readTheme(memoryStorage(stored === null ? {} : { [THEME_KEY]: stored })))
    }
    expect(boot('throws')).toBe('papier')
  })
})
