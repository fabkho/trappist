import { ref } from 'vue'

/**
 * Layout C's second theme: "Blau", Bookretreats' own palette (cool paper, navy ink, the bow's
 * periwinkle, as layout A has it) on Libellus' structure — a theme and only a theme, every
 * layout stays C's. The member picks it on Mein Profil, as Libellus' Dark mode row; the choice is
 * hers (localStorage) and lands on `<html data-c-theme>`, which layout-c-blau.css reads. Paper,
 * Libellus' light, is the default.
 */
export const C_THEMES = ['papier', 'blau'] as const
export type CTheme = (typeof C_THEMES)[number]

const KEY = 'bookretreats.cTheme'

function stored(): CTheme {
  if (typeof window === 'undefined') return 'papier'
  return window.localStorage.getItem(KEY) === 'blau' ? 'blau' : 'papier'
}

export const cTheme = ref<CTheme>(stored())

function apply(theme: CTheme) {
  if (typeof document !== 'undefined') document.documentElement.dataset.cTheme = theme
}
apply(cTheme.value)

export function setCTheme(theme: CTheme) {
  cTheme.value = theme
  window.localStorage.setItem(KEY, theme)
  apply(theme)
}
