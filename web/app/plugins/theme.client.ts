import { useThemeStore } from '~/stores/theme'

/**
 * The theme switch (Mein Profil, Konto) reads the stored choice once, at boot.
 * The head manager owns the theme-color tag (nuxt.config.ts declares it for the
 * static HTML), so its colour is declared here from the store: the surface of
 * the theme that is showing.
 */
export default defineNuxtPlugin(() => {
  const theme = useThemeStore()
  theme.start()
  useHead({ meta: [{ name: 'theme-color', content: () => theme.colors[theme.theme] }] })
})
