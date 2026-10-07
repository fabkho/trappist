import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// Data-layer suite against the real local Supabase stack (SPEC.md §12).
// Plain Node, no Nuxt runtime: the data layer is framework-free on purpose.
export default defineConfig({
  resolve: {
    // `~` is Nuxt's name for the app folder; the stores import through it (tests/support/nuxt.ts).
    alias: { '@': resolve('./app'), '~': resolve('./app'), '#ui': resolve('./layers/ui') },
  },
  // Stores branch on `import.meta.client`; a Vitest run stands in for the browser.
  define: { 'import.meta.client': 'true' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['./tests/support/global-setup.ts'],
    // Every test talks to one shared stack and one shared mailbox, and GoTrue
    // rate-limits sign-ins per IP. Running the files in sequence keeps the
    // suite well under those limits and the failures readable.
    fileParallelism: false,
    // Mail delivery and a handful of round trips per test; the default 5s is
    // tight on a cold stack.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
