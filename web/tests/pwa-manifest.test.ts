import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The page links its web app manifest. @vite-pwa/nuxt writes `manifest.webmanifest` but only adds the
 * `<link rel="manifest">` through `<NuxtPwaManifest />`; without the link Chrome on Android finds no
 * manifest, installs no WebAPK and a home-screen shortcut opens with Chrome's header (back button, ⋯).
 * No stack needed.
 */
describe('the installable app', () => {
  const config = readFileSync(fileURLToPath(new URL('../nuxt.config.ts', import.meta.url)), 'utf8')

  it('links its manifest from the static HTML', () => {
    expect(config).toMatch(/rel:\s*'manifest',\s*href:\s*'\/manifest\.webmanifest'/)
  })

  it('stays inside one scope that starts at the root', () => {
    expect(config).toMatch(/id:\s*'\/'/)
    expect(config).toMatch(/start_url:\s*'\/'/)
    expect(config).toMatch(/scope:\s*'\/'/)
    expect(config).toMatch(/display:\s*'standalone'/)
  })
})
