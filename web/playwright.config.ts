import { defineConfig, devices } from '@playwright/test'

// User flows on a phone-sized viewport. Together with docs/parity.md these are
// the behavioral reference for any native port (SPEC.md §8).
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://localhost:3000',
    ...devices['iPhone 15'],
    // WebKit is closest to Safari on iPhone, where most members will be.
    browserName: 'webkit',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
