import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * Which test files need the local Supabase stack: those that import a fixture
 * from `tests/support/` other than the Nuxt stand-in (`stack`, `member`, `push`,
 * `photo`, `conversation` all reach the stack). Decided from the imports, so a
 * new file lands in the right project without a list to keep.
 */
const testFiles = readdirSync(resolve('./tests')).filter((name) => name.endsWith('.test.ts'))
const needsStack = (name: string) =>
  /from '\.\/support\/(?!nuxt')/.test(readFileSync(resolve(`./tests/${name}`), 'utf8'))
const stackFiles = testFiles.filter(needsStack).map((name) => `tests/${name}`)
const unitFiles = testFiles.filter((name) => !needsStack(name)).map((name) => `tests/${name}`)

// Two projects (SPEC.md §12). Plain Node, no Nuxt runtime: the data layer is framework-free on purpose.
//   unit   pure rules, stores with the Nuxt stand-in: no stack, milliseconds (`pnpm test:unit`)
//   stack  the data layer and the stores against the real local stack (`pnpm test:stack`)
// `pnpm test` runs both. CI runs `unit` while the stack is still starting.
const shared = {
  resolve: {
    // `~` is Nuxt's name for the app folder; the stores import through it (tests/support/nuxt.ts).
    // `#layers/ui` is the shared UI base's folder, the alias Nuxt makes of the layer's name; plain Node does not
    // know it: the installed package, or the checkout `UI_LAYER` points at (ui.config.ts).
    alias: {
      '@': resolve('./app'),
      '~': resolve('./app'),
      // Nuxt's name for the app's root, which the map's font files come in through.
      '~~': resolve('./'),
      '#layers/ui': process.env.UI_LAYER || resolve('./node_modules/@fabkho/ui'),
      // The chat layer (@fabkho/chat), the same way: the installed package, or the checkout `CHAT_LAYER` points at (chat.config.ts).
      '#layers/chat': process.env.CHAT_LAYER || resolve('./node_modules/@fabkho/chat'),
    },
  },
  // Stores branch on `import.meta.client`; a Vitest run stands in for the browser.
  define: { 'import.meta.client': 'true' },
}

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: 'unit',
          include: unitFiles,
          environment: 'node',
          // `pnpm test` runs this project first, then `stack` (they differ in workers).
          sequence: { groupOrder: 0 },
        },
      },
      {
        // Components that are props only (`components/book`, `components/chat/ChatBookCard.vue`): the real SFCs mounted with
        // Vue Test Utils in happy-dom. The base's `Ui*` parts and Nuxt's auto-imports are stood in for by
        // `tests/components/setup.ts`; no stack, no Nuxt. Runs with `unit` (`pnpm test:unit`).
        ...shared,
        plugins: [vue()],
        test: {
          name: 'components',
          include: ['tests/components/**/*.test.ts'],
          environment: 'happy-dom',
          setupFiles: ['./tests/components/setup.ts'],
          sequence: { groupOrder: 0 },
        },
      },
      {
        ...shared,
        test: {
          name: 'stack',
          include: stackFiles,
          environment: 'node',
          sequence: { groupOrder: 1 },
          globalSetup: ['./tests/support/global-setup.ts'],
          // Every test talks to one shared stack and one shared mailbox, and makes
          // its own members, codes and weekends (unique addresses, a test domain),
          // so files can run side by side. Two at a time: most of a file's time is
          // waiting for the stack, and fixture members no longer go through mail, so
          // GoTrue's per-IP limits stay out of reach (locally 38 → 26 s; four at a
          // time also passed, but CI has two cores and the stack wants them too).
          fileParallelism: true,
          maxWorkers: 2,
          // One module graph for all files instead of one per file: the stores, the
          // data layer and supabase-js are imported once (locally 63 → 48 s, a sixth
          // of the CPU). Safe because every file builds its own clients and Pinia
          // (tests/support/nuxt.ts) and nothing keeps state at module level.
          isolate: false,
          // Mail delivery and a handful of round trips per test; the default 5s is
          // tight on a cold stack.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
})
