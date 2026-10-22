import { defineConfig } from '@playwright/test'
import { appServer } from './e2e/support/server'

// The group chat's screenshots (`scripts/groups-shots.spec.ts`, docs/parity.md „Gruppe“): a script outside the suite and
// outside CI, on the app's own port (`E2E_PORT`, default 4319). No global sweep: its scene (members, a 1:1, groups) must outlive
// the run that made it, so the same data can be photographed by two builds of the app (`SHOTS_PHASE=before` on `main`,
// `after` on the branch) and the 1:1 screens compared byte for byte. Run it against a stack of your own and stop that after.
const PORT = Number(process.env.E2E_PORT ?? 4319)

export default defineConfig({
  testDir: './scripts',
  timeout: 5 * 60_000,
  use: { baseURL: `http://localhost:${PORT}`, browserName: 'webkit' },
  webServer: appServer(PORT),
})
