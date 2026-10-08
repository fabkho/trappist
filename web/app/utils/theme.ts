/**
 * The colour theme (docs/DESIGN.md §2, port-plan step 2): Blau, Bookretreats' own
 * palette and the default (the owner, 2026-10-08), or Papier, Libellus' light
 * room. Only colours change between them, never layout. Framework-free, so Vitest
 * pins it in plain Node and a native port copies it line for line (after
 * Libellus' utils/theme.ts).
 *
 * The theme is a setting of this device, not of the member: it lives in local
 * storage, never in Supabase, and outside the `trappist.` prefix that deleting
 * the account clears, so the way in keeps the theme she chose.
 */

/** The themes design/tokens.json defines, in its own order (design/build.mjs `THEMES`). */
export const THEMES = ['papier', 'blau'] as const
export type Theme = (typeof THEMES)[number]
/**
 * The one a member sees who never chose one — the switch in Mein Profil changes it
 * — and the theme a page without `data-theme` and the parked iOS app take
 * (design/build.mjs `DEFAULT_THEME`).
 */
export const DEFAULT_THEME: Theme = 'blau'

/** The local-storage key. */
export const THEME_KEY = 'bookretreats.theme'

/** The colour the browser chrome and the status bar take in each theme: the room's surface. */
export type ThemeColors = Record<Theme, string>

/** The slice of Storage the theme needs; `window.localStorage` fits. */
export type ThemeStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

/** What a stored string means; anything unknown is the default. */
export function parseTheme(raw: string | null | undefined): Theme {
  return (THEMES as readonly string[]).includes(raw ?? '') ? (raw as Theme) : DEFAULT_THEME
}

export function readTheme(storage: ThemeStorage): Theme {
  try {
    return parseTheme(storage.getItem(THEME_KEY))
  } catch {
    // Storage can be unavailable (private mode, blocked): the default then.
    return DEFAULT_THEME
  }
}

export function writeTheme(storage: ThemeStorage, theme: Theme): void {
  try {
    storage.setItem(THEME_KEY, theme)
  } catch {
    // Not kept, but the switch still works for this visit.
  }
}

/** The slice of Document the theme touches. */
export type ThemeDocument = {
  documentElement: { setAttribute: (name: string, value: string) => void }
  querySelectorAll: (selector: string) => ArrayLike<{ setAttribute: (name: string, value: string) => void }>
}

/**
 * Puts a theme on the page: `data-theme` on <html>, which the generated CSS
 * switches on, and the colour of the theme-color tag (the browser chrome; the
 * status bar of the installed app).
 */
export function applyTheme(doc: ThemeDocument, theme: Theme, colors: ThemeColors): void {
  doc.documentElement.setAttribute('data-theme', theme)
  const tags = doc.querySelectorAll('meta[name="theme-color"]')
  for (let i = 0; i < tags.length; i++) tags[i]!.setAttribute('content', colors[theme])
}

/**
 * The script inlined first thing in <head> (nuxt.config.ts), so the stored
 * theme is on the page before the first paint: no flash of the other theme
 * while the app boots. It runs before any module loads, so it is a string that
 * repeats readTheme and the attribute of applyTheme in plain ES5;
 * tests/theme.test.ts runs it against the same cases. It runs before the
 * theme-color tag is parsed, so that one follows once the app runs: the head
 * manager keeps it (plugins/theme.client.ts).
 */
export function themeBootScript(): string {
  return `(function(){var t=${JSON.stringify(DEFAULT_THEME)};try{var s=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(${JSON.stringify(THEMES)}.indexOf(s)>=0)t=s}catch(e){}document.documentElement.setAttribute("data-theme",t)})()`
}
