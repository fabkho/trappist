import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve('./src'),
      // Native module; the fake is an in-memory keychain with the same three
      // calls, so src/lib/secureStorage.ts runs for real under Node.
      'expo-secure-store': resolve('./tests/support/fake-secure-store.ts'),
    },
  },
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
