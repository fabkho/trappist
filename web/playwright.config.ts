import { defineConfig, devices } from '@playwright/test'

// Its own port, away from the usual dev-server range, and never reused: a run
// that found something else listening would otherwise test that app instead.
// A taken port fails loudly at startup. `E2E_PORT` moves it, so two checkouts
// (or two agents) can run their flows side by side.
const PORT = Number(process.env.E2E_PORT ?? 4317)

// User flows on a phone-sized viewport. Together with docs/parity.md these are
// the behavioral reference for any native port (SPEC.md §8).
export default defineConfig({
  testDir: './e2e',
  // Sweeps the run's fixtures (and stale ones of any run) off the shared stack before and after.
  globalSetup: './e2e/support/global-sweep.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['iPhone 15'],
    // WebKit is closest to Safari on iPhone, where most members will be.
    browserName: 'webkit',
  },
  // The map and the sheet flows both sign in the seeded dev account by email code. Run side by
  // side, the second code request for the same address is refused as too soon, so the sheet waits
  // for the map; everything else (fresh members per test) keeps running in parallel.
  //
  // host.spec.ts makes a member of its own the host for one flow (one host at most, so the seed's
  // Nina steps aside meanwhile). Side by side with the Orga flows, which need Nina as the host, either
  // could fail; it runs after all of them. Alone: `pnpm e2e --project host --no-deps`.
  projects: [
    { name: 'flows', testIgnore: /(map|sheet|host)\.spec\.ts$/ },
    { name: 'dev-account-map', testMatch: /map\.spec\.ts$/ },
    { name: 'dev-account-sheet', testMatch: /sheet\.spec\.ts$/, dependencies: ['dev-account-map'] },
    { name: 'host', testMatch: /host\.spec\.ts$/, dependencies: ['flows', 'dev-account-sheet'] },
  ],
  webServer: {
    // nuxt itself, not `pnpm dev`: stopping pnpm leaves nuxt running in its own
    // process group, holding the port, and the run never exits.
    command: `./node_modules/.bin/nuxt dev --port ${PORT}`,
    // A stand-in Geoapify key, so the city search takes the production path;
    // the flows answer api.geoapify.com themselves (`stubGeoapify`), and a
    // failing answer shows the search unavailable (no Photon with a key, #47).
    //
    // A VAPID public key, so push (#18) is offered as in production: the local
    // development key of the README (public by nature; the flows stand in for
    // the browser's push side, `e2e/support/push.ts`, and never send).
    env: {
      NUXT_PUBLIC_GEOAPIFY_KEY: process.env.NUXT_PUBLIC_GEOAPIFY_KEY || 'e2e-stub-key',
      NUXT_PUBLIC_VAPID_PUBLIC_KEY:
        process.env.NUXT_PUBLIC_VAPID_PUBLIC_KEY ||
        'BMNun7aR1NjIFUBW1DtHaW0M3jPuixLPUONC0-BpAke6gcRApY1sn6dlM8-oxjpcnRBVDneTf8U7I12nFh8LSF0',
    },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
