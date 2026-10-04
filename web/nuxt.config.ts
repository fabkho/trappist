import tailwindcss from '@tailwindcss/vite'

// Trappist web — the reference app (SPEC.md §2). Everything sits behind the
// sign-in, so there is nothing to render on the server: SPA, built to static
// files for Cloudflare Pages.
// What a shared link shows (Open Graph); see app.head below.
const PREVIEW = {
  url: 'https://app.bookretreats-with-nina.com/',
  title: 'Trappist',
  description: 'Die App für die Bücher-Wochenenden von Bookretreats with Nina: die anderen Leserinnen auf der Karte, ihre Lieblingsbücher und ein Platz zum Schreiben. Nur mit Einladung.',
  imageAlt: 'Trappist, mit der Schleife von Bookretreats with Nina',
}

export default defineNuxtConfig({
  compatibilityDate: '2026-09-28',
  ssr: false,
  devtools: { enabled: true },

  modules: ['@pinia/nuxt', '@vite-pwa/nuxt'],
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
        // The link preview (Open Graph) WhatsApp, iMessage and co. build when an invite link is
        // shared. They read the static HTML without running the app, so the tags live here, the
        // same for every address. The image is web/og/og.html, rendered to public/og.png
        // (`node og/build.mjs`); its URL must be absolute.
        { name: 'description', content: PREVIEW.description },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Trappist' },
        { property: 'og:locale', content: 'de_DE' },
        { property: 'og:title', content: PREVIEW.title },
        { property: 'og:description', content: PREVIEW.description },
        { property: 'og:url', content: PREVIEW.url },
        { property: 'og:image', content: `${PREVIEW.url}og.png` },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: PREVIEW.imageAlt },
        { name: 'twitter:card', content: 'summary_large_image' },
        // Private and invite-only: previews yes, search engines no.
        { name: 'robots', content: 'noindex, nofollow' },
      ],
      link: [{ rel: 'apple-touch-icon', href: '/icon-180.png' }],
    },
  },

  // Cloudflare Pages treats a project with a top-level 404.html as a static site and answers
  // every address that is no file with HTTP 404 (the app still loaded from it, but link previews
  // and invite links got a "not found"). Without it, Pages serves the app (index.html) with 200
  // for every route: an SPA. Nuxt adds /404.html to the prerendered routes for `nuxt generate`;
  // leave it out. (200.html stays: other static hosts use it as the SPA fallback.)
  //
  // No crawling either: with crawled links Nuxt also wrote sign-in/index.html, sign-up/ and
  // verify/ (the same SPA shell), and Pages redirects /sign-in?code=X to /sign-in/?code=X for a
  // folder; the route guard then sent the trailing-slash address on to /sign-in and the invite
  // link's code was lost. Only index.html (and 200.html) are written now; every route is the SPA.
  nitro: {
    prerender: { crawlLinks: false, ignore: ['/404.html'] },
  },

  // Filled from NUXT_PUBLIC_SUPABASE_URL / NUXT_PUBLIC_SUPABASE_ANON_KEY and
  // NUXT_PUBLIC_GEOAPIFY_KEY (.env). Without the Geoapify key the city search
  // falls back to Photon (slow, but it works). NUXT_PUBLIC_VAPID_PUBLIC_KEY is
  // the public half of the Web Push key pair (#18); without it the app offers
  // no push notifications at all.
  runtimeConfig: {
    public: { supabaseUrl: '', supabaseAnonKey: '', geoapifyKey: '', vapidPublicKey: '' },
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
      // Web Push (#18): the `push` and `notificationclick` listeners, a static
      // script next to the generated worker (public/push-sw.js). generateSW
      // stays; its precache is untouched.
      importScripts: ['/push-sw.js'],
    },
    devOptions: { enabled: false },
  },
})
