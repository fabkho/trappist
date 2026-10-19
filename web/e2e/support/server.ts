import type { PlaywrightTestConfig } from '@playwright/test'

/**
 * The app as the flows and the guide script run it: `nuxt dev` on a port of its own
 * (see playwright.config.ts and playwright.guide.config.ts).
 *
 * nuxt itself, not `pnpm dev`: stopping pnpm leaves nuxt running in its own
 * process group, holding the port, and the run never exits.
 *
 * A stand-in Geoapify key, so the city search takes the production path;
 * the flows answer api.geoapify.com themselves (`stubGeoapify`), and a
 * failing answer shows the search unavailable (no Photon with a key, #47).
 *
 * A stand-in KLIPY key, so the chat offers GIFs; the flows answer api.klipy.com and
 * static.klipy.com themselves (chat-media.spec's `stubKlipy`), never the real KLIPY (a test
 * key allows 100 calls an hour). Always the stand-in, whatever the environment says.
 *
 * A VAPID public key, so push (#18) is offered as in production: the local
 * development key of the README (public by nature; the flows stand in for
 * the browser's push side, `e2e/support/push.ts`, and never send).
 */
export function appServer(port: number): NonNullable<PlaywrightTestConfig['webServer']> {
  return {
    command: `./node_modules/.bin/nuxt dev --port ${port}`,
    env: {
      // Leaves the dev-only accessibility and hints modules out (nuxt.config.ts, $development).
      TRAPPIST_E2E: '1',
      NUXT_PUBLIC_GEOAPIFY_KEY: process.env.NUXT_PUBLIC_GEOAPIFY_KEY || 'e2e-stub-key',
      NUXT_PUBLIC_KLIPY_KEY: 'e2e-stub-key',
      NUXT_PUBLIC_VAPID_PUBLIC_KEY:
        process.env.NUXT_PUBLIC_VAPID_PUBLIC_KEY ||
        'BMNun7aR1NjIFUBW1DtHaW0M3jPuixLPUONC0-BpAke6gcRApY1sn6dlM8-oxjpcnRBVDneTf8U7I12nFh8LSF0',
    },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  }
}
