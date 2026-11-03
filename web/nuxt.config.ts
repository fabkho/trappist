import { readdirSync, readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import { bootRecoveryScript } from './app/utils/bootRecovery'
import { storageRuntimeCaching } from './app/utils/storageCache'
import { themeBootScript, type ThemeColors } from './app/utils/theme'
import { releaseNotes } from './app/utils/whatsNew'
import { chatLayer } from './chat.config'
import { uiLayer } from './ui.config'

// The browser chrome, the installed app's status bar and its splash take their colour from the
// same token source as the CSS: the room's surface, per theme (design/tokens.json).
const tokens = JSON.parse(readFileSync(new URL('../design/tokens.json', import.meta.url), 'utf8'))
const surface: ThemeColors = tokens.color.surface.$value
if (!surface?.papier || !surface?.blau) throw new Error('design/tokens.json: color.surface needs a papier and a blau value')

// Was ist neu (README, "Releases"): this build's version (version.txt at the repository root, written by
// release-please) and its hand-written German note (app/content/whats-new/<version>.md). Read once, at
// build time; only the one note that applies ends up in the app (utils/whatsNew.ts picks it).
const readOrEmpty = (url: URL) => {
  try {
    return readFileSync(url, 'utf8')
  } catch {
    return ''
  }
}
const noteDir = new URL('./app/content/whats-new/', import.meta.url)
const noteFiles = Object.fromEntries(
  readdirSync(noteDir)
    .filter((name) => /^\d+\.\d+\.\d+\.md$/.test(name))
    .map((name) => [name, readOrEmpty(new URL(name, noteDir))]),
)
const release = releaseNotes(readOrEmpty(new URL('../version.txt', import.meta.url)), noteFiles)

// The fonts asked for with the page instead of once the stylesheet is read (main.css loads them
// all): the interface's text and titles and a member's name in the serif italic. Matched by the
// file names Fontsource gives them.
const PRELOADED_FONTS = /^(geist-latin-(400|500)-normal|newsreader-latin-500-italic)\.[\w-]+\.woff2$/

// Bookretreats web (repo name: trappist) — the reference app (SPEC.md §2). Everything sits behind the
// sign-in, so there is nothing to render on the server: SPA, built to static
// files for Cloudflare Pages.
// What a shared link shows (Open Graph); see app.head below.
const PREVIEW = {
  url: 'https://app.bookretreats-with-nina.com/',
  title: 'Bookretreats',
  description: 'Die App für die Bücher-Wochenenden von Bookretreats with Nina: die anderen Leserinnen auf der Karte, ihre Lieblingsbücher und ein Platz zum Schreiben. Nur mit Einladung.',
  imageAlt: 'Bookretreats with Nina: das B mit der Schleife und der Schriftzug',
}

export default defineNuxtConfig({
  compatibilityDate: '2026-09-28',
  ssr: false,
  devtools: { enabled: true },

  // The shared UI base (ui.config.ts): the `Ui*` components, their composables and utils, `#layers/ui`; and the chat layer
  // (chat.config.ts, @fabkho/chat): the chat's client rules, `#layers/chat`.
  extends: [...uiLayer(), ...chatLayer()],
  modules: ['@pinia/nuxt', '@vite-pwa/nuxt'],
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundled up front. Vite finds a dependency when the first page that imports it loads, then
    // re-optimises and reloads the open pages (a dynamic import of the page meanwhile fails with
    // "Importing a module script failed"): the first visit to /karte (maplibre-gl), a member sheet
    // (vaul-vue, thumbhash), the Orga's invite (uqr). The first full `pnpm e2e` of a fresh checkout
    // hit exactly that in whatever flow was starting at the time (docs/CI.md, "The first e2e run").
    // Everything the app imports from node_modules belongs in this list.
    optimizeDeps: { include: ['@supabase/supabase-js', 'maplibre-gl', 'thumbhash', 'uqr', 'vaul-vue', '@fabkho/ui > thumbhash', '@sentry/nuxt'] },
    // Every chunk's and asset's hash in base36 instead of rolldown's base64, so every URL under /_nuxt/
    // is new (hotfix 1.19.1). At the 1.19.0 deploy Cloudflare Pages answered five new chunks with the SPA
    // fallback (index.html, 200) under `/_nuxt/*`'s `immutable, max-age=31536000`; browsers and service
    // workers that fetched them then keep that HTML for a year and start to a blank page ("Expected a
    // JavaScript-or-Wasm module script but the server responded with a MIME type of text/html"). A
    // purge cleans the edge, not their caches: only new URLs do. Leave it at base36 (going back to
    // base64 would bring the old, poisoned URLs back).
    //
    // Sentry's chunk (utils/sentryInit.ts, only imported when a DSN is set) is the one chunk with a name: the
    // service worker must not precache it (`pwa.workbox.globIgnores` below), or every member would download
    // ~55 kB gzip of an SDK that is off. The other chunks keep Nuxt's `[hash].js`.
    build: {
      rolldownOptions: {
        output: {
          hashCharacters: 'base36',
          chunkFileNames: (chunk: { name: string }) => (chunk.name === 'sentryInit' ? '_nuxt/sentry-[hash].js' : '_nuxt/[hash].js'),
        },
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'de' },
      // The public name is Bookretreats; "Trappist" is only the repo's (docs/DESIGN.md §6).
      title: 'Bookretreats',
      meta: [
        // viewport-fit=cover so the installed app can draw under the notch;
        // screens pad with env(safe-area-inset-*).
        // interactive-widget=resizes-content: Chrome on Android shrinks the page
        // to what the keyboard leaves, so whatever sits at the bottom (a sheet,
        // the search palette, the chat's composer) stands on the keyboard by
        // itself, the way an Android app's window resizes. The UI layer's keyboard
        // code (@fabkho/ui, utils/keyboard.ts) counts on it: without it Chrome lays
        // the keyboard over the page and pans to the field, and a sheet's header
        // goes off the top. Safari ignores it and lays the keyboard over the page,
        // which useKeyboardViewport follows (and holds the page still for).
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
        // Blau's surface in the static HTML (the default theme); the theme plugin follows her choice.
        { name: 'theme-color', content: surface.blau },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        // The label under the icon on an iPhone's home screen.
        { name: 'apple-mobile-web-app-title', content: 'Bookretreats' },
        // The link preview (Open Graph) WhatsApp, iMessage and co. build when an invite link is
        // shared. They read the static HTML without running the app, so the tags live here, the
        // same for every address. The image is web/og/og.html, rendered to public/og.png
        // (`node og/build.mjs`); its URL must be absolute.
        { name: 'description', content: PREVIEW.description },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Bookretreats' },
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
      // Before anything else in <head>: puts the stored theme on <html> before the first paint,
      // so the app never flashes the other theme while it boots (utils/theme.ts). Then the way out
      // of a start whose entry could not be loaded: a reload, at most once a minute (utils/bootRecovery.ts).
      script: [
        { key: 'theme-boot', innerHTML: themeBootScript(), tagPosition: 'head', tagPriority: 'critical' },
        { key: 'boot-recovery', innerHTML: bootRecoveryScript(), tagPosition: 'head', tagPriority: 'critical' },
      ],
      // The icons come from docs/brand (`node ../docs/brand/app-icons.mjs`): the chosen 4a.
      link: [
        // The manifest has to be linked from the page itself: @vite-pwa/nuxt writes the file but
        // adds the <link> only through its <NuxtPwaManifest /> component, which nothing used, so
        // Chrome on Android never saw a manifest (no WebAPK, a plain browser shortcut with the
        // back button and the ⋯ menu on top). In the static HTML so it is there before any script
        // runs; `nuxt dev` serves no manifest (devOptions.enabled is false).
        ...(process.env.NODE_ENV === 'production' ? [{ rel: 'manifest', href: '/manifest.webmanifest' }] : []),
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'icon', href: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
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

  // The theme store repaints the theme-color tag with these when the member switches the theme
  // (stores/theme.ts). `release`: the build's version and its German note (composables/useWhatsNew.ts).
  appConfig: { themeColors: surface, release },

  hooks: {
    // Font preloads (main.css): the build's manifest lists the entry stylesheet's fonts; the
    // three in PRELOADED_FONTS are marked for preloading, so the page asks for them at once
    // (`<link rel="preload" as="font" crossorigin>`) instead of after parsing the CSS.
    'build:manifest'(manifest) {
      for (const record of Object.values(manifest)) {
        if (PRELOADED_FONTS.test(record.file?.split('/').pop() ?? '')) {
          record.preload = true
          record.resourceType = 'font'
          record.mimeType = 'font/woff2'
        }
      }
    },
  },

  // Filled from NUXT_PUBLIC_SUPABASE_URL / NUXT_PUBLIC_SUPABASE_ANON_KEY and
  // NUXT_PUBLIC_GEOAPIFY_KEY (.env). Without the Geoapify key the city search
  // falls back to Photon (slow, but it works). NUXT_PUBLIC_VAPID_PUBLIC_KEY is
  // the public half of the Web Push key pair (#18); without it the app offers
  // no push notifications at all. NUXT_PUBLIC_KLIPY_KEY is KLIPY's app key for the
  // chat's GIF picker (#68): it sits in the request path, so it ships in the bundle;
  // without it the chat has no GIF button.
  // Source maps only for the one build that uploads them to Sentry (.github/workflows/release.yml, „Source maps
  // to Sentry“): `hidden` writes the `.map` files without a `sourceMappingURL` comment, which changes no chunk, so
  // the file names equal those of Cloudflare's build. The Pages build never sets this: members get no maps.
  sourcemap: process.env.SENTRY_SOURCEMAPS ? { client: 'hidden', server: false } : undefined,

  // Nuxt writes a `<link rel="prefetch">` into the page for every lazy chunk. Sentry's must not be one: a build
  // without a DSN would still download it (and the one with a DSN fetches it by itself).
  hooks: {
    'build:manifest': (manifest) => {
      for (const item of Object.values(manifest)) {
        if (/(^|\/)sentry-[\w-]+\.js$/.test(item.file ?? '')) {
          item.prefetch = false
          item.preload = false
        }
      }
    },
  },

  runtimeConfig: {
    public: { supabaseUrl: '', supabaseAnonKey: '', geoapifyKey: '', vapidPublicKey: '', klipyKey: '', sentryDsn: '' },
  },

  // Nuxt's own "outdated build" poll (hourly `latest.json`) makes the *next navigation* a hard reload,
  // unasked, in the middle of whatever she is doing — and into the old service worker's stale shell.
  // The app looks for a new release itself (plugins/app-update.client.ts, utils/appUpdate.ts) and asks
  // before it reloads. A chunk that went missing still reloads the page (that part stays).
  experimental: { checkOutdatedBuildInterval: false },
  // Accessibility and hints in Nuxt DevTools (AGENTS.md, "Dev a11y and hints"): `nuxt dev` only, never in a build
  // (`$development` keeps both modules out of `nuxt generate` altogether), and off in the Playwright run
  // (`TRAPPIST_E2E`, e2e/support/server.ts): an axe scan after every tap would only slow WebKit down.
  $development: {
    modules: process.env.TRAPPIST_E2E ? [] : ['@nuxt/a11y', '@nuxt/hints'],
    a11y: { logIssues: true },
    // A SPA renders nothing on a server: no hydration to compare, no SSR render to find unused
    // components in. Web vitals, third-party scripts and the HTML check stay on.
    hints: { features: { hydration: false, lazyLoad: false } },
  },

  // Installable from the home screen; required for Web Push on iOS (16.4+).
  pwa: {
    // `prompt`: a new service worker installs and then waits; the app says so (stores/appUpdate.ts) and
    // activates it on her tap („Jetzt aktualisieren“). `autoUpdate` swapped the worker under a running
    // page at once and reloaded, and only ever looked for one on a navigation — which an installed iPhone
    // app almost never makes (docs/parity.md, „App-Update“).
    registerType: 'prompt',
    manifest: {
      // name: the install dialogs; short_name: the label under the icon (Android).
      name: 'Bookretreats with Nina',
      short_name: 'Bookretreats',
      lang: 'de',
      // The app's identity for Chrome, independent of the start URL: a later change of start_url
      // does not turn the installed app into a second one.
      id: '/',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      // No `orientation`: the installed app turns with the phone (WCAG 1.3.4).
      // The splash and the title bar of the installed app: the default theme's (Blau) surface.
      background_color: surface.blau,
      theme_color: surface.blau,
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        // The motif inside the central 80 % circle, so a launcher's mask never cuts into it.
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      navigateFallback: '/',
      // `prompt` waits for her tap (the worker answers the page's SKIP_WAITING message), then takes over
      // every open window at once, so the reload that follows already runs on the new worker. A first
      // install claims the page as well, and Web Push (below) needs no reload to reach it.
      skipWaiting: false,
      clientsClaim: true,
      // The module's defaults only picked up the build-meta JSON under `nuxt generate`;
      // the app shell, chunks and fonts have to be listed to be precached.
      globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
      // Not Sentry's chunk (see `vite.build` above): fetched only by a build that has a DSN, when it is needed.
      globIgnores: ['**/_nuxt/sentry-*.js'],
      // Web Push (#18): the `push` and `notificationclick` listeners, a static
      // script next to the generated worker (public/push-sw.js). generateSW
      // stays; its precache is untouched.
      importScripts: ['/push-sw.js'],
      // What of Supabase Storage is kept, and how (app/utils/storageCache.ts,
      // web/AGENTS.md, "Storage images"): the bytes of a photo were downloaded again on
      // every look, because a signed URL is minted anew each time and a new address
      // is a miss for every cache. The private rule keys on the object's path.
      runtimeCaching: storageRuntimeCaching,
    },
    devOptions: { enabled: false },
  },
})
