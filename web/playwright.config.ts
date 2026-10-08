import { defineConfig, devices } from '@playwright/test'
import { appServer } from './e2e/support/server'

// Its own port, away from the usual dev-server range, and never reused: a run
// that found something else listening would otherwise test that app instead.
// A taken port fails loudly at startup. `E2E_PORT` moves it, so a second checkout
// (or agent) can start its own app while it waits for the stack's run lock
// (`e2e/support/run-lock.ts`): its own port and its own domain, but the one stack
// in turn.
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
  webServer: appServer(PORT),
})
