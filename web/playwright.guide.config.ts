import { defineConfig } from '@playwright/test'
import { appServer } from './e2e/support/server'

// The install guide's screenshots (`pnpm guide`, docs/guide/README.md): one script, scripts/guide.spec.ts,
// outside the e2e suite and outside CI. The device (an iPhone 13 at twice the pixels, German locale)
// is set by the script itself. Its own default port, away from the suite's (4317), so a guide run
// and a flow run can sit side by side; `E2E_PORT` moves it.
const PORT = Number(process.env.E2E_PORT ?? 4318)

export default defineConfig({
  testDir: './scripts',
  // Sweeps the run's fixtures (Ida and her code) off the shared stack before and after, like the suite.
  globalSetup: './e2e/support/global-sweep.ts',
  use: { baseURL: `http://localhost:${PORT}`, browserName: 'webkit' },
  webServer: appServer(PORT),
})
