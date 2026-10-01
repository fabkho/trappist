import tailwindcss from '@tailwindcss/vite'

// Trappist web — the reference app (SPEC.md §2). Everything sits behind the
// sign-in, so there is nothing to render on the server: SPA, built to static
// files for Cloudflare Pages.
export default defineNuxtConfig({
  compatibilityDate: '2026-09-28',
  ssr: false,
  devtools: { enabled: true },

  modules: [
    '@pinia/nuxt',
    '@vite-pwa/nuxt',
    // The design playgrounds (`/prototype`, `/prototype-b`) are dev tools: dropping the route
    // keeps the page and everything under `components/proto/` out of the
    // production bundle, because nothing imports them any more.
    (_options, nuxt) => {
      nuxt.hook('pages:extend', (pages) => {
        if (nuxt.options.dev) return
        const strip = (list: typeof pages) => {
          for (let i = list.length - 1; i >= 0; i--) {
            const page = list[i]!
            if (page.path.startsWith('/prototype')) list.splice(i, 1)
            else if (page.children?.length) strip(page.children)
          }
        }
        strip(pages)
      })
    },
  ],
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },

  app: {
    head: {
      htmlAttrs: { lang: 'de' },
      title: 'Trappist',
      meta: [
        // viewport-fit=cover so the installed app can draw under the notch;
        // screens pad with env(safe-area-inset-*).
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#F9F7F4' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      ],
      link: [{ rel: 'apple-touch-icon', href: '/icon-180.png' }],
    },
  },

  // Filled from NUXT_PUBLIC_SUPABASE_URL / NUXT_PUBLIC_SUPABASE_ANON_KEY (.env).
  runtimeConfig: {
    public: { supabaseUrl: '', supabaseAnonKey: '' },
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
      background_color: '#F9F7F4',
      theme_color: '#F9F7F4',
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
