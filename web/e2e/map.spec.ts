import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { ownPin } from './support/karte'
import { emailCooldown, mailCount, readMailedCode, sleep, TEST_DOMAIN } from '../tests/support/stack'

/**
 * Karte for a complete profile (SPEC.md §4.3, #10, #11, #13), as the seeded dev
 * account (dev@trappist.local, Leipzig) sees the twelve demo members of
 * supabase/seed.sql. Other runs leave test members behind (most of them in
 * Freiburg), so the flows look at demo members who live alone in their city.
 *
 * She signs in once, through the screens and the mailed code, and every flow
 * reuses that session. The tiles are answered locally (empty land): the map's
 * own rules are Vitest's (tests/map-helpers.test.ts for clusters, the filter,
 * the style and the obstacles under the faces; tests/map-store.test.ts for a
 * failed load and being alone). Three journeys here.
 */

const DEV = 'dev@trappist.local'
const SESSION = join(tmpdir(), `trappist-map-e2e-${TEST_DOMAIN}.json`)

/** de000000-0000-4000-8000-0000000000NN, the seed's ids (01 is the dev account). */
const seedId = (n: number) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LENA = { id: seedId(5), label: 'Lena Schmidt, München', at: [11.58, 48.14] }
const IDA = { id: seedId(13), label: 'Ida Lehmann, Nürnberg', at: [11.08, 49.45] }
const HELENA = { id: seedId(11), label: 'Helena Richter, Heidelberg', at: [8.69, 49.4] }
const KATHARINA = { id: seedId(8), label: 'Katharina Fischer, Dresden', at: [13.74, 51.05] }
const PAULA = { id: seedId(10), label: 'Paula Neumann, Bremen', at: [8.81, 53.08] }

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

/** Dev builds put the map on the window, for the flows that need to move the camera. */
type TrappistWindow = {
  __trappistMap: {
    jumpTo(options: { center: number[]; zoom: number }): void
    getZoom(): number
    getCenter(): { lng: number; lat: number }
  }
}

const marker = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })

async function openKarte(page: Page) {
  await page.goto('/karte')
  await expect(ownPin(page)).toBeVisible()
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
  test.beforeEach(async ({ page }) => stubTiles(page))

  test('loads with the members as faces labelled "Name, Stadt", her own one marked, and the attribution', async ({ page }) => {
    await openKarte(page)
    await expect(page.getByTestId('karte.canvas')).toHaveClass(/opacity-100/)
    await expect(page.getByTestId('karte.canvas').locator('canvas')).toBeVisible()

    // Her own face folds like everyone else's, and so do the others': what stands apart at the opening
    // view depends on who else the shared stack holds. At the deepest zoom nothing folds, so there every
    // face is its own button, named "Name, Stadt".
    await expect(ownPin(page)).toHaveCount(1)
    for (const member of [LENA, IDA, HELENA, KATHARINA, PAULA]) {
      await page.evaluate((at) => (window as unknown as TrappistWindow).__trappistMap.jumpTo({ center: at, zoom: 13 }), member.at)
      await expect(marker(page, member.label)).toBeVisible()
      await expect(marker(page, member.label)).toHaveAttribute('data-member-id', member.id)
    }

    // "Zu meinem Ort": the camera comes in on her city, where her face stands on its own, named as before.
    await page.getByTestId('karte.locate').click()
    const own = page.getByTestId('karte.markerMe')
    await expect(own).toHaveAccessibleName('Dev Testerin, Leipzig')
    await expect(own).toHaveAttribute('data-member-id', seedId(1))

    // The map's licence: OpenStreetMap, OpenFreeMap and OpenMapTiles are named and linked.
    const attribution = page.getByTestId('karte.attribution')
    await expect(attribution).toBeVisible()
    await expect(attribution.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    )
    await expect(attribution.getByRole('link', { name: 'OpenFreeMap' })).toBeVisible()
    await expect(attribution.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible()
  })

  // Karte stays in memory (definePageMeta keepalive): the same map, at the same place, without a reload.
  test('going to Friends and back keeps the same map, at the same place and zoom', async ({ page }) => {
    await openKarte(page)
    const canvas = page.getByTestId('karte.canvas')
    await expect(canvas).toHaveClass(/opacity-100/)
    const instance = await canvas.getAttribute('data-map-instance')
    expect(instance).toBeTruthy()
    await page.evaluate(() => (window as unknown as TrappistWindow).__trappistMap.jumpTo({ center: [11.1, 49.4], zoom: 8.5 }))
    const camera = () =>
      page.evaluate(() => {
        const map = (window as unknown as TrappistWindow).__trappistMap
        return { zoom: map.getZoom(), lng: map.getCenter().lng, lat: map.getCenter().lat }
      })
    const before = await camera()

    await page.getByTestId('tabs.inbox').click()
    await expect(page).toHaveURL(/\/friends$/)
    await expect(canvas).toHaveCount(0)
    await page.getByTestId('tabs.karte').click()
    await expect(page).toHaveURL(/\/karte$/)

    await expect(canvas).toBeVisible()
    await expect(canvas).toHaveAttribute('data-map-instance', instance!)
    await expect(canvas).toHaveClass(/opacity-100/)
    const after = await camera()
    expect(after.zoom).toBeCloseTo(before.zoom, 3)
    expect(after.lng).toBeCloseTo(before.lng, 3)
    expect(after.lat).toBeCloseTo(before.lat, 3)
    // The chips and the faces are there at once.
    await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'true')
    await expect(ownPin(page)).toHaveCount(1)
  })

  test('narrows the map to one weekend, and keeps the choice across tabs and a reload', async ({ page }) => {
    await openKarte(page)
    await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'true')

    // Her own weekends come first after "Alle".
    const chips = page.getByTestId('karte.filter')
    // (Volume 7 is „Die Stille des Waldes“, Volume 5 „Volumne 16“: the chips say the number only.)
    await expect(chips.nth(0)).toHaveText('Volume 7')
    await expect(chips.nth(1)).toHaveText('Volume 5')

    // Lena is the one demo member of Volume 4 („Wintermärchen im Allgäu“).
    const winter = chips.filter({ hasText: /^Volume 4$/ })
    await winter.click()
    await expect(winter).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('karte.filterAll')).toHaveAttribute('aria-pressed', 'false')
    await expect(marker(page, LENA.label)).toBeVisible()
    for (const member of [IDA, HELENA, KATHARINA, PAULA]) await expect(marker(page, member.label)).toHaveCount(0)
    // Her own face stays, even under a weekend she did not go to.
    await expect(ownPin(page)).toBeVisible()

    await page.getByTestId('tabs.inbox').click()
    await expect(page).toHaveURL(/\/friends$/)
    await page.getByTestId('tabs.karte').click()
    await expect(ownPin(page)).toBeVisible()
    await expect(chips.filter({ hasText: /^Volume 4$/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(marker(page, IDA.label)).toHaveCount(0)

    await page.reload()
    await expect(ownPin(page)).toBeVisible()
    await expect(chips.filter({ hasText: /^Volume 4$/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(marker(page, LENA.label)).toBeVisible()
    await expect(marker(page, IDA.label)).toHaveCount(0)

    await page.getByTestId('karte.filterAll').click()
    await expect(marker(page, IDA.label)).toBeVisible()
  })

  // The chip row is a sideways scroller of its own (touch-action: pan-x) that sits over the map as a
  // sibling: a finger on it, on a chip or between two, scrolls the row and never pans the map. WebKit's
  // Playwright cannot synthesise a native touch pan (nor a wheel), so the swipe is asserted by what
  // decides it (the row is what is under the finger, pan-x, overflow) plus a scroll of the row that
  // leaves the camera where it is; the real finger is for a phone.
  test('the weekend chips scroll sideways and a tap still chooses one', async ({ page }) => {
    await openKarte(page)
    const row = page.getByRole('group', { name: /./ }).filter({ has: page.getByTestId('karte.filterAll') })
    const style = await row.evaluate((el) => {
      const c = getComputedStyle(el)
      return { touch: c.touchAction, overflowX: c.overflowX, events: c.pointerEvents, overscroll: c.overscrollBehaviorX }
    })
    expect(style).toEqual({ touch: 'pan-x', overflowX: 'auto', events: 'auto', overscroll: 'contain' })

    // Between two chips the row is under the finger, not the map.
    const gap = await row.evaluate((el) => {
      const [a, b] = Array.from(el.querySelectorAll('button')).slice(0, 2).map((x) => x.getBoundingClientRect())
      const x = (a!.right + b!.left) / 2
      const y = a!.top + a!.height / 2
      return { x, y, hit: document.elementFromPoint(x, y) === el }
    })
    expect(gap.hit).toBe(true)

    const camera = () => page.evaluate(() => JSON.stringify((window as unknown as TrappistWindow).__trappistMap.getCenter()))
    const before = await camera()
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await row.evaluate((el) => el.scrollTo({ left: 300 }))
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    expect(await camera()).toBe(before)

    // A tap chooses.
    const chip = page.getByTestId('karte.filter').nth(1)
    await chip.scrollIntoViewIfNeeded()
    await page.touchscreen.tap(...(await chip.boundingBox().then((b) => [b!.x + b!.width / 2, b!.y + b!.height / 2] as [number, number])))
    await expect(chip).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('karte.filterAll').scrollIntoViewIfNeeded()
    await page.getByTestId('karte.filterAll').click()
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
})
