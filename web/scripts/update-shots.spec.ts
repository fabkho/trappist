import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// Screenshots of the update row (Einstellungen → App) in Papier and Blau into UPDATE_SHOTS: 390 × 844, after the
// sheet went (2026-11-18) and one row does look → install.
// A script, not a test: `E2E_PORT=3106 UPDATE_SHOTS=… playwright test -c playwright.guide.config.ts update-shots`.
//
// Two states, both real, only held open: the server "deploys another build" (the route answers a different
// `latest.json`) with no waiting worker — nothing a press can install, so the line says the update is on its way —
// and the same deploy with a worker that waits, where the press installs it and the row says it is working.
const OUT = process.env.UPDATE_SHOTS || '/tmp/update-shots'
mkdirSync(OUT, { recursive: true })

test.use({
  ...devices['iPhone 13'],
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
})

test('update shots', async ({ browser }) => {
  test.setTimeout(240_000)
  const ida = await signUpMember('Ida Update')
  await completeMember(ida)

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
    // No worker waits and none installs: the deploy is only in `latest.json`, which is the state the owner sat in.
    await page.addInitScript(() => {
      const registration = { update: async () => undefined, waiting: null, installing: null }
      Object.defineProperty(ServiceWorkerContainer.prototype, 'getRegistration', { value: async () => registration })
    })
    await signInWithSession(page, ida)
    await page.route('**/builds/latest.json*', (route) => route.fulfill({ json: { id: 'shots-nachster-build' } }))

    const shot = (name: string, of = page) => of.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    // The row, still quiet, then what the look finds: deployed, with nothing a press could install.
    await page.goto('/profil/einstellungen')
    const check = page.getByTestId('settings.checkUpdate')
    await expect(check).toBeVisible({ timeout: 40_000 })
    await check.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await shot('1-einstellungen-app')
    await check.click()
    const line = page.getByTestId('settings.updateLine')
    await expect(line).toHaveAttribute('data-result', 'available', { timeout: 40_000 })
    await shot('2-update-unterwegs')

    // The same deploy with a worker that waits: the single press installs it, and the row says it is working.
    const waiting = await context.newPage()
    await waiting.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
    await waiting.addInitScript(() => {
      const worker = { state: 'installed', addEventListener: () => undefined, removeEventListener: () => undefined }
      const registration = { update: async () => undefined, waiting: worker, installing: null }
      Object.defineProperty(ServiceWorkerContainer.prototype, 'getRegistration', { value: async () => registration })
      Object.defineProperty(ServiceWorkerRegistration.prototype, 'waiting', { get: () => worker })
    })
    await waiting.route('**/builds/latest.json*', (route) => route.fulfill({ json: { id: 'shots-nachster-build' } }))
    await waiting.goto('/profil/einstellungen')
    const press = waiting.getByTestId('settings.checkUpdate')
    await expect(press).toBeVisible({ timeout: 40_000 })
    await press.scrollIntoViewIfNeeded()
    await press.click()
    await expect(press).toHaveText('Wird aktualisiert …')
    await waiting.waitForTimeout(400)
    await shot('3-update-wird-aktualisiert', waiting)

    await context.close()
  }
})
