import { defineStore } from 'pinia'

/**
 * Blau (the default) or Papier (utils/theme.ts has the rule). The store holds what
 * the switch shows and does what a tap means; the page already wears the stored
 * theme before the app boots, put there by the inline script in nuxt.config.ts.
 * Nothing writes the default: local storage holds a theme only once a member
 * switched, so her explicit choice always wins and a new device starts on Blau.
 */
export const useThemeStore = defineStore('theme', () => {
  const theme = ref<Theme>(DEFAULT_THEME)

  // The surface colour per theme, from tokens.json through nuxt.config.ts (appConfig).
  const colors = useAppConfig().themeColors as ThemeColors

  /** Run once by the theme plugin: reads the stored choice. */
  function start() {
    if (!import.meta.client) return
    theme.value = readTheme(window.localStorage)
  }

  /** The switch: keeps the theme on this device and puts it on the page. */
  function set(next: Theme) {
    theme.value = next
    if (!import.meta.client) return
    writeTheme(window.localStorage, next)
    applyTheme(document, next, colors)
  }

  return { theme, colors, start, set }
})
