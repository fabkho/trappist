import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql, TEST_WEEKEND_PREFIX } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

// Weekend screenshots (r10-weekend-title): 390 × 844 in Papier and Blau into WEEKEND_SHOTS. A script,
// not a test (run: playwright test -c playwright.guide.config.ts weekend-shots).
const OUT = process.env.WEEKEND_SHOTS || '/tmp/weekend-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

test('weekend shots', async ({ browser }) => {
  test.setTimeout(240_000)
  const nina = await signUpMember('Nina Sommer')
  await completeMember(nina)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])

  // A weekend with a title of its own (owner's round r10): the London weekend is no Volume and has no
  // number. Its location carries the run's prefix, so the sweep takes it afterwards.
  await sql(
    `insert into public.weekends (title, starts_on, ends_on, location, is_active)
     values ('Weekend London', '2026-11-06', '2026-11-09', $1, true)`,
    [`${TEST_WEEKEND_PREFIX} London, England`],
  )
  await sql(
    `insert into public.profile_weekends (profile_id, weekend_id)
     select $1, id from public.weekends where title = 'Weekend London'`,
    [nina.id],
  )

  for (const theme of ['papier', 'blau'] as const) {
    const ctx = await browser.newContext({ ...test.info().project.use })
    const page = await ctx.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, nina)

    // The Orga's weekend list: the titled one reads „Weekend London“ where the others say „Volume N“.
    await page.goto('/orga/wochenenden')
    await expect(page.getByTestId('weekends.row').first()).toBeVisible()
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(OUT, `1-liste-${theme}.png`) })

    // The form with „Eigener Titel“ chosen and the title typed.
    await page.goto('/orga/wochenenden/neu')
    await page.getByTestId('weekendForm.kind.title').click()
    await page.getByTestId('weekendForm.title').fill('Weekend London')
    await page.getByTestId('weekendForm.location').fill('London, England')
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(OUT, `2-formular-${theme}.png`) })

    // The stored weekend: the choice shows what it is.
    const [{ id }] = await sql<{ id: string }>(`select id from public.weekends where title = 'Weekend London'`)
    await page.goto(`/orga/wochenenden/${id}`)
    await expect(page.getByTestId('weekendForm.kind.title')).toHaveAttribute('aria-checked', 'true')
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(OUT, `3-wochenende-${theme}.png`) })

    // What a member sees: the map's filter chips carry the title, and her profile's facts row too.
    await page.goto('/karte')
    await expect(page.getByTestId('karte.filter').first()).toBeVisible()
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(OUT, `4-karte-${theme}.png`) })

    await page.goto('/profil')
    await expect(page.getByTestId('profile.weekends')).toBeVisible()
    await page.waitForTimeout(800)
    await page.screenshot({ path: join(OUT, `5-profil-${theme}.png`) })

    await ctx.close()
  }
})
