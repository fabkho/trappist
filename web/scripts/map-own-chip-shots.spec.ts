import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'

/**
 * Screenshots of the map's own-weekend chip (r10-map-own-chip): 390 × 844 in Papier and Blau into
 * MAP_OWN_CHIP_SHOTS. A script, not a test:
 *   E2E_PORT=3175 MAP_OWN_CHIP_SHOTS=… pnpm exec playwright test -c playwright.guide.config.ts map-own-chip-shots
 *
 * The state shown is the real one: the seeded dev account (dev@trappist.local, her Volumes 7 and 5)
 * on the real tiles of OpenFreeMap. Three states per theme: at rest ("Alle"), her own chip chosen,
 * another chip chosen — so the mark can be told apart from the chosen state in both themes.
 */
const OUT = process.env.MAP_OWN_CHIP_SHOTS || '/tmp/map-own-chip-shots'
mkdirSync(OUT, { recursive: true })

const DEV = 'dev@trappist.local'

test.use({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin' })

/**
 * Signs the dev account in through the form (the mailed code), as e2e/map.spec.ts does. Another
 * checkout may be signing her in at the same moment: the code request can then be refused for coming
 * too soon after theirs, or a newer code can replace hers. Either way: wait, then try again.
 */
async function signIn(page: Page) {
  for (let attempt = 1; ; attempt++) {
    try {
      await emailCooldown()
      const before = await mailCount(DEV)
      await page.goto('/sign-in')
      await page.getByTestId('signIn.email').fill(DEV)
      await page.getByTestId('signIn.submit').click()
      await expect(page).toHaveURL(/\/verify$/, { timeout: 10_000 })
      for (let i = 0; i < 50 && (await mailCount(DEV)) === before; i++) await sleep(200)
      await page.getByTestId('verify.code').fill(await readMailedCode(DEV))
      await expect(page).toHaveURL(/\/karte$/, { timeout: 10_000 })
      return
    } catch (error) {
      if (attempt >= 4) throw error
      await sleep(2_000 + Math.random() * 3_000)
    }
  }
}

test('the own-weekend chip: at rest, chosen, and beside another chosen chip', async ({ browser }) => {
  test.setTimeout(300_000)
  const device = test.info().project.use

  // Signed in once, the way the flow does, and her session taken out of localStorage: the second theme
  // starts from it instead of asking for a second mailed code.
  const first = await browser.newContext({ ...device })
  const page = await first.newPage()
  await signIn(page)
  const session = await page.evaluate(() => {
    const key = Object.keys(window.localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
    return key ? ([key, window.localStorage.getItem(key)!] as const) : null
  })
  if (!session) throw new Error('No session in localStorage after signing in')
  await first.close()

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...device })
    await context.addInitScript(
      ([key, value, t]) => {
        window.localStorage.setItem(key, value)
        window.localStorage.setItem('bookretreats.theme', t)
        // The Nuxt devtools badge is not part of the app; it stays out of the shots.
        addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style')
          style.textContent = '#nuxt-devtools-container { display: none !important; }'
          document.head.append(style)
        })
      },
      [...session, theme] as const,
    )
    const page = await context.newPage()
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    await page.goto('/karte')
    await expect(page.getByTestId('karte.canvas')).toHaveClass(/opacity-100/, { timeout: 40_000 })
    // The tiles of OpenFreeMap (no stub): the map the owner knows, land and water in the theme.
    await page.waitForTimeout(2_500)

    const chips = page.getByTestId('karte.filter')
    const own = page.locator('[data-testid="karte.filter"][data-own="true"]')
    // Her own Volumes sit first (the order is unchanged), both marked, the accessible name says it.
    await expect(own).toHaveCount(2)
    await expect(chips.first()).toHaveText('Volume 7')
    await expect(own.first()).toHaveAccessibleName('Volume 7, du warst dabei')
    await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'true')
    await shot('1-alle-das-eigene-volume-markiert')

    // Hers chosen: the strong fill of the chosen state over the tint, the dot stays.
    await own.first().click()
    await expect(own.first()).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(700)
    await shot('2-das-eigene-volume-gewaehlt')

    // Another Volume chosen: hers stay tinted and dotted beside it, plainly a different state. The
    // first chip that is not hers — the row is long (the stack carries other runs' weekends still).
    const others = page.locator('[data-testid="karte.filter"]:not([data-own="true"])')
    const other = others.first()
    await other.click()
    await expect(other).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'false')
    console.log(`${theme}: another Volume chosen: ${await other.textContent()}`)
    await page.waitForTimeout(700)
    await shot('3-ein-anderes-volume-gewaehlt')

    await context.close()
  }
})
