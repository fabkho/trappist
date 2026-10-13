import { defineConfig, devices } from '@playwright/test'
import { appServer } from './e2e/support/server'

// Its own port, away from the usual dev-server range, and never reused: a run
// that found something else listening would otherwise test that app instead.
// A taken port fails loudly at startup. `E2E_PORT` moves it, so a second checkout
// (or agent) can start its own app while it waits for the stack's run lock
// (`e2e/support/run-lock.ts`): its own port and its own domain, but the one stack
// in turn.
const PORT = Number(process.env.E2E_PORT ?? 4317)

// The CI runner has two cores where a laptop has many, so the flows there are slower and a
// frame can come seconds late: the timeouts below are set apart from the local ones.
const CI = Boolean(process.env.CI)

// Recording a voice message needs a microphone: WebKit cannot fake one, Chromium can (a generated tone,
// no prompt). An Android phone in Chrome is who records this way (audio/mp4 since Chrome 126, or webm/opus);
// the iPhone's recording is what Safari does and is tried by hand (docs/parity.md, "Voice messages").
// CI installs WebKit only (release.yml, ci.yml), so there the project is left out unless `E2E_CHROMIUM=1`
// (and Chromium is installed): the flows that receive and play a voice message are WebKit's and run everywhere.
const voiceRecord = CI && !process.env.E2E_CHROMIUM
  ? []
  : [
      {
        name: 'voice-record',
        testMatch: /chat-voice-record\.spec\.ts$/,
        use: {
          ...devices['Pixel 7'],
          browserName: 'chromium' as const,
          permissions: ['microphone'],
          launchOptions: {
            args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
          },
        },
      },
    ]

// An Android phone's viewport in Chrome for the flows that must hold there too (a sheet's place on the
// screen, sheet-flush.spec.ts). Like the voice recording it needs Chromium, which CI does not install.
const android = CI && !process.env.E2E_CHROMIUM
  ? []
  : [
      {
        name: 'android',
        testMatch: /sheet-flush\.spec\.ts$/,
        use: { ...devices['Pixel 7'], browserName: 'chromium' as const },
      },
    ]

// User flows on a phone-sized viewport. Together with docs/parity.md these are
// the behavioral reference for any native port (SPEC.md §8).
export default defineConfig({
  testDir: './e2e',
  // Sweeps the run's fixtures (and stale ones of any run) off the shared stack before and after.
  globalSetup: './e2e/support/global-sweep.ts',
  // A run that hangs ends here, by the run itself, and not by the job: the job's 25-minute
  // `timeout-minutes` would kill it with no report, and this run is the release's gate
  // (`.github/workflows/release.yml`, the `flows` job). A healthy run is 6.0 minutes of
  // flows (run 37752443208), twice that with a retried test.
  globalTimeout: CI ? 15 * 60_000 : 0,
  // Libellus' CI values: the runner's two cores deliver frames late, and 5 s was what
  // `member.sheet`'s detent assertion ran out of on that first run.
  timeout: CI ? 60_000 : 30_000,
  expect: { timeout: CI ? 10_000 : 5_000 },
  // A safety net, not the fix (docs/CI.md, "Playwright runs on a release"): the runner's
  // two cores are where a flow green on a laptop can still catch something the machine,
  // not the app, decided. The gate then reports it as flaky instead of holding the
  // release; locally a retry would hide the same thing from the person who can look at
  // it. The one flow that failed three release runs (sheet.spec.ts) is fixed in
  // MemberSheet.vue, and the flow itself waits for its drags to end now.
  retries: CI ? 1 : 0,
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
    { name: 'flows', testIgnore: /(map|sheet|host|chat-voice-record)\.spec\.ts$/ },
    ...voiceRecord,
    ...android,
    { name: 'dev-account-map', testMatch: /map\.spec\.ts$/ },
    { name: 'dev-account-sheet', testMatch: /sheet\.spec\.ts$/, dependencies: ['dev-account-map'] },
    { name: 'host', testMatch: /host\.spec\.ts$/, dependencies: ['flows', 'dev-account-sheet'] },
  ],
  webServer: appServer(PORT),
})
