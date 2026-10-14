import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// Screenshots of the update tap (r10-update-tap): 390 × 844 in Papier and Blau into UPDATE_SHOTS.
// A script, not a test: `E2E_PORT=3172 UPDATE_SHOTS=… playwright test -c playwright.guide.config.ts update-shots`.
//
// The state shown is the real one, only held open: the server "deploys another build" (the route answers a
// different `latest.json`), and a stand-in registration reports a worker that never finishes installing, so
// the tap's bounded wait stays visible for the length of the screenshot instead of a second.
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
    // A registration whose worker is installing and never finishes: the look and the tap wait their bound.
    await page.addInitScript(() => {
      const installing = { state: 'installing', addEventListener: () => undefined, removeEventListener: () => undefined }
      const registration = { update: async () => undefined, waiting: null, installing }
      Object.defineProperty(ServiceWorkerContainer.prototype, 'getRegistration', { value: async () => registration })
    })
    await signInWithSession(page, ida)
    // The server deploys another build than the one this page runs.
    await page.route('**/builds/latest.json*', (route) => route.fulfill({ json: { id: 'shots-nachster-build' } }))

    const shot = (name: string, of = page) => of.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    // The sheet rises on its own once a look has answered.
    await page.goto('/feed')
    const apply = page.getByTestId('update.apply')
    await expect(apply).toBeVisible({ timeout: 40_000 })
    await page.waitForTimeout(300)
    await shot('1-sheet-neue-version')

    // The tap: the button says what it is doing (bounded; it reloads when the bound is up).
    await apply.click()
    await expect(apply).toHaveText('Wird aktualisiert …')
    await page.waitForTimeout(400)
    await shot('2-sheet-wird-aktualisiert')

    // Einstellungen, the same tap on „Neu laden“.
    const settings = await context.newPage()
    await settings.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
    await settings.addInitScript(() => {
      const installing = { state: 'installing', addEventListener: () => undefined, removeEventListener: () => undefined }
      const registration = { update: async () => undefined, waiting: null, installing }
      Object.defineProperty(ServiceWorkerContainer.prototype, 'getRegistration', { value: async () => registration })
    })
    await settings.route('**/builds/latest.json*', (route) => route.fulfill({ json: { id: 'shots-nachster-build' } }))
    await settings.goto('/profil/einstellungen')
    // The sheet is app-wide and would sit over Einstellungen: „Später“ puts it away for this page.
    const later = settings.getByTestId('update.later')
    if (await later.isVisible({ timeout: 40_000 }).catch(() => false)) await later.click()
    const reload = settings.getByTestId('settings.reload')
    await expect(reload).toBeVisible()
    await expect(reload).toHaveText('Neu laden')
    await reload.scrollIntoViewIfNeeded()
    await settings.waitForTimeout(400)
    await shot('3-einstellungen-app', settings)
    await reload.click()
    await expect(reload).toHaveText('Wird aktualisiert …')
    await expect(settings.getByTestId('settings.appVersion')).toBeVisible()
    await settings.waitForTimeout(600)
    await settings.locator('[data-testid="settings.app"]').scrollIntoViewIfNeeded()
    await shot('4-einstellungen-wird-aktualisiert', settings)

    await context.close()
  }
})

