import tailwindcss from '@tailwindcss/vite'

// Trappist web — the reference app (SPEC.md §2). Everything sits behind the
// sign-in, so there is nothing to render on the server: SPA, built to static
// files for Cloudflare Pages.
export default defineNuxtConfig({
  compatibilityDate: '2026-09-28',
  ssr: false,
  devtools: { enabled: true },

  modules: ['@pinia/nuxt', '@vite-pwa/nuxt'],

  // Design prototypes under `pages/prototype/` exist in `nuxt dev` only.
  hooks: {
    'pages:extend'(pages) {
      if (process.env.NODE_ENV !== 'production') return
      for (let i = pages.length - 1; i >= 0; i--) {
        if (pages[i]!.path.startsWith('/prototype')) pages.splice(i, 1)
      }
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundled up front: otherwise the first visit to /karte in dev stops to
    // re-optimise it and reloads the page.
    optimizeDeps: { include: ['maplibre-gl'] },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'de' },
      title: 'Trappist',
      meta: [
        // viewport-fit=cover so the installed app can draw under the notch;
        // screens pad with env(safe-area-inset-*).
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#F7F9FC' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      ],
      link: [{ rel: 'apple-touch-icon', href: '/icon-180.png' }],
    },
  },

  // Filled from NUXT_PUBLIC_SUPABASE_URL / NUXT_PUBLIC_SUPABASE_ANON_KEY and
  // NUXT_PUBLIC_GEOAPIFY_KEY (.env). Without the Geoapify key the city search
  // falls back to Photon (slow, but it works).
  runtimeConfig: {
    public: { supabaseUrl: '', supabaseAnonKey: '', geoapifyKey: '' },
  },

  // Installable from the home screen; required for Web Push on iOS (16.4+).
  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'Trappist',
      short_name: 'Trappist',
      lang: 'de',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#F7F9FC',
      theme_color: '#F7F9FC',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      navigateFallback: '/',
      // The module's defaults only picked up the build-meta JSON under `nuxt generate`;
      // the app shell, chunks and fonts have to be listed to be precached.
      globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
    },
    devOptions: { enabled: false },
  },
})
