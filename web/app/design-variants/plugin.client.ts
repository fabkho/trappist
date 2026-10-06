import { createApp } from 'vue'
import ThemePicker from './ThemePicker.vue'
import { DEFAULT_VARIANT, STORAGE_KEY, isVariant } from './variants'
// Layout C's own theme switch (Mein Profil): puts the stored choice on <html> before the app mounts.
import './c/theme/theme'

/**
 * Dev only (nuxt.config.ts `$development.plugins`): puts the chosen design
 * variant on <html data-theme> before the app mounts and floats the picker
 * over it. `?theme=<key>` picks one and is kept for the tab in sessionStorage,
 * so every screen after it keeps the variant.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const fromUrl = new URL(window.location.href).searchParams.get('theme')
  if (isVariant(fromUrl)) sessionStorage.setItem(STORAGE_KEY, fromUrl)
  const stored = sessionStorage.getItem(STORAGE_KEY)
  document.documentElement.dataset.theme = isVariant(stored) ? stored : DEFAULT_VARIANT

  nuxtApp.hook('app:mounted', () => {
    if (document.getElementById('design-variant-picker')) return
    const host = document.createElement('div')
    host.id = 'design-variant-picker'
    document.body.append(host)
    createApp(ThemePicker).mount(host)
  })
})
