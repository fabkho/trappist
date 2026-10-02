import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { emailCooldown, mailCount, readMailedCode, sleep, TEST_DOMAIN } from '../tests/support/stack'

/**
 * Karte for a complete profile (SPEC.md §4.3, #10, #11, #13), as the seeded dev
 * account (dev@trappist.local, Leipzig) sees the twelve demo members of
 * supabase/seed.sql. Other runs leave test members behind (most of them in
 * Freiburg), so the flows look at demo members who live alone in their city.
 *
 * She signs in once, through the screens and the mailed code, and every flow
 * reuses that session. The tiles are answered locally (empty land) except in
 * the one flow that loads OpenFreeMap for real.
 */

const DEV = 'dev@trappist.local'
const SESSION = join(tmpdir(), `trappist-map-e2e-${TEST_DOMAIN}.json`)

/** de000000-0000-4000-8000-0000000000NN, the seed's ids (01 is the dev account). */
const seedId = (n: number) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LENA = { id: seedId(5), label: 'Lena Schmidt, München' }
const IDA = { id: seedId(13), label: 'Ida Lehmann, Nürnberg' }
const HELENA = { id: seedId(11), label: 'Helena Richter, Heidelberg' }
const KATHARINA = { id: seedId(8), label: 'Katharina Fischer, Dresden' }
const PAULA = { id: seedId(10), label: 'Paula Neumann, Bremen' }

/**
 * Signs the dev account in through the form. Another checkout, or the sheet suite running in
 * parallel, may be signing her in at the same moment: the code request can then be refused for
 * coming too soon after theirs, or a newer code can replace hers. Either way: wait, then try again.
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

/** OpenFreeMap answered locally: a TileJSON whose tiles are all empty land. */
async function stubTiles(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/planet') {
      await route.fulfill({
        json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/stub/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 },
        headers: { 'access-control-allow-origin': '*' },
      })
      return
    }
    await route.fulfill({
      body: Buffer.alloc(0),
      contentType: 'application/x-protobuf',
      headers: { 'access-control-allow-origin': '*' },
    })
  })
}

/** `map_members` as the database answers it, with only her own row left: nobody else on the map. */
async function aloneOnTheMap(page: Page) {
  await page.route('**/rest/v1/rpc/map_members', async (route) => {
    const response = await route.fetch()
    const rows = (await response.json()) as { is_me: boolean }[]
    await route.fulfill({ response, json: rows.filter((row) => row.is_me) })
  })
}

const marker = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

async function openKarte(page: Page) {
  await page.goto('/karte')
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
}

test.describe('Karte', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async ({ browser }) => {
    // Signing in may have to wait out the email cooldown of a parallel sign-in of the same account.
    test.setTimeout(180_000)
    // The suite's `storageState` applies to this context too: start it signed out.
    writeFileSync(SESSION, JSON.stringify({ cookies: [], origins: [] }))
    const context = await browser.newContext()
    const page = await context.newPage()
    await stubTiles(page)
    await signIn(page)
    await context.storageState({ path: SESSION })
    await context.close()
  })

  test.use({ storageState: SESSION })

  test('loads OpenFreeMap for real, in our style, with the attribution', async ({ page }) => {
    const tiles: number[] = []
    page.on('response', (response) => {
      if (/tiles\.openfreemap\.org\/planet\/.+\.pbf/.test(response.url())) tiles.push(response.status())
    })
    const tileJson = page.waitForResponse('https://tiles.openfreemap.org/planet')
    await page.goto('/karte')
    expect((await tileJson).status()).toBe(200)
    await expect.poll(() => tiles.length, { timeout: 15_000 }).toBeGreaterThan(0)
    expect(tiles.every((status) => status === 200)).toBe(true)

    await expect(page.getByTestId('karte.canvas')).toHaveClass(/opacity-100/)
    await expect(page.getByTestId('karte.canvas').locator('canvas')).toBeVisible()
    const attribution = page.getByTestId('karte.attribution')
    await expect(attribution).toBeVisible()
    await expect(attribution.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    )
    await expect(attribution.getByRole('link', { name: 'OpenFreeMap' })).toBeVisible()
    await expect(attribution.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible()
  })

  test.describe('with local tiles', () => {
    test.beforeEach(async ({ page }) => stubTiles(page))

    test('shows the members as faces labelled "Name, Stadt", her own one marked', async ({ page }) => {
      await openKarte(page)

      const own = page.getByTestId('karte.markerMe')
      await expect(own).toHaveCount(1)
      await expect(own).toHaveAccessibleName('Dev Testerin, Leipzig')
      await expect(own).toHaveAccessibleDescription('Das bist du. Öffnet dein Profil.')
      await expect(own).toHaveAttribute('data-member-id', seedId(1))

      for (const member of [LENA, IDA, HELENA, KATHARINA, PAULA]) {
        await expect(marker(page, member.label)).toBeVisible()
        await expect(marker(page, member.label)).toHaveAttribute('data-member-id', member.id)
      }
      // Faces are 40 with a 44 touch target.
      const box = await marker(page, LENA.label).boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(44)
      expect(box?.height).toBeGreaterThanOrEqual(44)
    })

    test('folds overlapping faces into a cluster that flies in and opens up when tapped', async ({ page }) => {
      await openKarte(page)

      // Johanna and Mira both live in Berlin, a few hundred metres apart.
      const berlin = page.locator('[data-testid="karte.cluster"][aria-label*="Johanna Krüger"]')
      await expect(berlin).toHaveCount(1)
      await expect(berlin).toHaveAccessibleName(/Mitglieder: .*Johanna Krüger.*Mira Hoffmann|Mitglieder: .*Mira Hoffmann.*Johanna Krüger/)
      await expect(berlin).toHaveAccessibleDescription('Zum Vergrößern tippen.')
      await expect(marker(page, 'Johanna Krüger, Berlin')).toHaveCount(0)

      await berlin.click()
      await expect(marker(page, 'Johanna Krüger, Berlin')).toBeVisible()
      await expect(marker(page, 'Mira Hoffmann, Berlin')).toBeVisible()
      await expect(berlin).toHaveCount(0)
    })

    test('narrows the map to one weekend, and keeps the choice across tabs and a reload', async ({ page }) => {
      await openKarte(page)
      await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'true')

      // Her own weekends come first after "Alle".
      const chips = page.getByTestId('karte.filter')
      await expect(chips.nth(0)).toHaveText('Die Stille des Waldes')
      await expect(chips.nth(1)).toHaveText('Volumne 16')

      // Lena is the one demo member of "Wintermärchen im Allgäu".
      const winter = chips.filter({ hasText: 'Wintermärchen im Allgäu' })
      await winter.click()
      await expect(winter).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'false')
      await expect(marker(page, LENA.label)).toBeVisible()
      for (const member of [IDA, HELENA, KATHARINA, PAULA]) await expect(marker(page, member.label)).toHaveCount(0)
      // Her own face stays, even under a weekend she did not go to.
      await expect(page.getByTestId('karte.markerMe')).toBeVisible()

      await page.getByTestId('tabs.inbox').click()
      await expect(page).toHaveURL(/\/inbox$/)
      await page.getByTestId('tabs.karte').click()
      await expect(page.getByTestId('karte.markerMe')).toBeVisible()
      await expect(chips.filter({ hasText: 'Wintermärchen im Allgäu' })).toHaveAttribute('aria-pressed', 'true')
      await expect(marker(page, IDA.label)).toHaveCount(0)

      await page.reload()
      await expect(page.getByTestId('karte.markerMe')).toBeVisible()
      await expect(chips.filter({ hasText: 'Wintermärchen im Allgäu' })).toHaveAttribute('aria-pressed', 'true')
      await expect(marker(page, LENA.label)).toBeVisible()
      await expect(marker(page, IDA.label)).toHaveCount(0)

      await page.getByTestId('karte.filterAll').click()
      await expect(marker(page, IDA.label)).toBeVisible()
    })

    test('opens a member with ?mitglied=, and her own face opens Profil', async ({ page }) => {
      await openKarte(page)
      await marker(page, LENA.label).click()
      await expect(page).toHaveURL(new RegExp(`/karte\\?mitglied=${LENA.id}$`))

      await page.goto('/karte')
      await page.getByTestId('karte.markerMe').click()
      await expect(page).toHaveURL(/\/profil$/)
    })

    // The whole of M2 in one go: a face on the map opens her sheet, and the request goes out from there.
    // Withdrawn again at the end, so the seed's states stay as they are for the other flows.
    test('a face on the map opens her sheet, and a request goes out from it', async ({ page }) => {
      await openKarte(page)
      await marker(page, LENA.label).click()
      await expect(page.getByTestId('member.sheet')).toBeVisible()
      await expect(page.getByTestId('member.name')).toHaveText('Lena Schmidt')
      await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'none')

      await page.getByTestId('member.connect').click()
      await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'requested')
      await expect(page.getByTestId('member.requestedButton')).toHaveText('Angefragt')

      // Still requested after the sheet is closed and the face tapped again: it reached the database.
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('member.sheet')).toHaveCount(0)
      await expect(page).toHaveURL(/\/karte$/)
      await marker(page, LENA.label).click()
      await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'requested')

      await page.getByTestId('member.requestedButton').click()
      await page.getByTestId('member.withdrawConfirm').click()
      await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'none')
    })

    test('"Zu meinem Ort" flies to her own face', async ({ page }) => {
      await openKarte(page)
      const locate = page.getByRole('button', { name: 'Zu meinem Ort' })
      await expect(locate).toHaveAttribute('data-testid', 'karte.locate')
      await locate.click()

      // Her face lands in the middle of the open map, between the filter band and what floats above the tab bar.
      const viewport = page.viewportSize()!
      const band = (await page.getByTestId('karte.filterAll').boundingBox())!
      const floor = (await locate.boundingBox())!
      const middle = { x: viewport.width / 2, y: (band.y + band.height + floor.y) / 2 }
      await expect
        .poll(async () => {
          const box = (await page.getByTestId('karte.markerMe').boundingBox())!
          return Math.hypot(box.x + box.width / 2 - middle.x, box.y + box.height / 2 - middle.y)
        })
        .toBeLessThan(24)
    })

    test('says calmly that she is alone, and still shows her own face', async ({ page }) => {
      await aloneOnTheMap(page)
      await openKarte(page)
      const empty = page.getByTestId('karte.empty')
      await expect(empty).toContainText('Noch ist niemand außer dir hier')
      await expect(empty).toContainText('Sobald die anderen von den Wochenenden ihr Profil fertig haben')
      await expect(page.getByTestId('karte.marker')).toHaveCount(0)
      // Her face moves up out from under the card.
      const own = page.getByTestId('karte.markerMe')
      await expect(own).toBeVisible()
      await expect
        .poll(async () => {
          const face = (await own.boundingBox())!
          const card = (await empty.boundingBox())!
          return face.y + face.height <= card.y
        })
        .toBe(true)

      // Under a weekend the sentence says so.
      await page.getByTestId('karte.filter').first().click()
      await expect(empty).toContainText('Von diesem Wochenende ist sonst noch niemand hier')
    })

    test('a failed load shows a calm banner, and "Erneut laden" brings the members', async ({ page }) => {
      let failing = true
      await page.route('**/rest/v1/rpc/map_members', async (route) => {
        if (failing) await route.abort('internetdisconnected')
        else await route.fallback()
      })
      await page.goto('/karte')
      const banner = page.getByTestId('karte.error')
      await expect(banner).toBeVisible()
      await expect(banner).toHaveAttribute('role', 'alert')
      await expect(page.getByTestId('karte.markerMe')).toHaveCount(0)
      await expect(page.getByTestId('karte.empty')).toHaveCount(0)

      failing = false
      await page.getByTestId('karte.retry').click()
      await expect(banner).toHaveCount(0)
      await expect(page.getByTestId('karte.markerMe')).toBeVisible()
      await expect(marker(page, LENA.label)).toBeVisible()
    })
  })
})
