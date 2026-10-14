import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createProfile, type Place } from '../app/data/profile'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// Screenshots of the second location (owner's test round 10, `r10-second-location`): the Wohnort sheet of
// Profil bearbeiten with both places, her profile naming both, the map with a face at each place, and the
// sheet somebody else sees of her. 390 × 844 in Papier and Blau. A script, not a test
// (run: E2E_PORT=3167 playwright test -c playwright.guide.config.ts second-location-shots).
//
// One test with both themes: the two members exist once (a second pair of the same places would fold into
// the first on the map — the stack is shared with every other run).
const OUT = process.env.SECOND_LOCATION_SHOTS || '/tmp/second-location-shots'
mkdirSync(OUT, { recursive: true })

test.use({
  ...devices['iPhone 13'],
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
})

/** Hannover + Greifswald: the owner's member who lives in both. */
const HANNOVER: Place = { name: 'Hannover', lat: 52.3759, lng: 9.732 }
const GREIFSWALD: Place = { name: 'Greifswald', lat: 54.0969, lng: 13.3821 }
/** Somebody else's two places, so the map has company: Köln + Dresden. */
const KOELN: Place = { name: 'Köln', lat: 50.9375, lng: 6.9603 }
const DRESDEN: Place = { name: 'Dresden', lat: 51.0504, lng: 13.7373 }
/** Between Hannover and Greifswald, at a zoom that holds both faces (they are ~250 km apart). */
const BETWEEN = [11.56, 53.24]

/** Dev builds put the map on the window, for the script that has to move the camera. */
type TrappistWindow = { __trappistMap: { jumpTo(options: { center: number[]; zoom: number }): void } }

async function setPlaces(member: Member, first: Place, second: Place) {
  const profile = createProfile(member.client)
  const { data, error } = await profile.getOwnProfile()
  if (!data) throw new Error(`Could not read the own profile: ${error}`)
  const saved = await profile.saveAboutYou({ name: member.name, birthDate: data.birthDate!, city: first, city2: second })
  if (saved.error) throw new Error(`Could not set the places: ${saved.error}`)
}

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

test('second location shots (Papier and Blau)', async ({ browser }) => {
  test.setTimeout(300_000)
  const [ida, berit] = await Promise.all([signUpMember('Ida Zweitort'), signUpMember('Berit Zweitort')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  await Promise.all([setPlaces(ida, HANNOVER, GREIFSWALD), setPlaces(berit, KOELN, DRESDEN)])

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    // 1. Profil bearbeiten → Wohnort: both places, the second one with its way out.
    await page.goto('/profil/bearbeiten?feld=city', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('wizardAbout.city2')).toBeVisible()
    await expect(page.getByTestId('wizardAbout.city')).toHaveValue('Hannover')
    await expect(page.getByTestId('wizardAbout.city2')).toHaveValue('Greifswald')
    await page.waitForTimeout(600)
    await shot('1-wohnort-zwei-orte')

    // 2. Her profile: the mono line names both places ("HANNOVER · GREIFSWALD").
    await page.goto('/profil', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('profile.meta')).toContainText('Hannover')
    await page.waitForTimeout(600)
    await shot('2-profil-zwei-orte')

    // 3. The map: a face at each of her places (Hannover and Greifswald), the same face twice.
    await page.goto('/karte', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('karte.canvas')).toHaveClass(/opacity-100/)
    await expect(page.getByTestId('karte.markerMe')).toHaveCount(1)
    await page.evaluate(
      ([center, zoom]) => (window as unknown as TrappistWindow).__trappistMap.jumpTo({ center: center as number[], zoom: zoom as number }),
      [BETWEEN, 6] as [number[], number],
    )
    // Both faces, named after the place each one stands for; then a moment for the tiles and the drop-in.
    await expect(page.getByRole('button', { name: 'Ida Zweitort, Hannover' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ida Zweitort, Greifswald' })).toBeVisible()
    await page.waitForTimeout(3_000)
    await shot('3-karte-zwei-pins')

    // 4. What the others see of her: the profile sheet, both cities under her name.
    await page.goto(`/karte?mitglied=${berit.id}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('member.meta')).toContainText('Köln')
    await expect(page.getByTestId('member.meta')).toContainText('Dresden')
    await page.waitForTimeout(900)
    await shot('4-mitglied-zwei-orte')

    await context.close()
  }
})
