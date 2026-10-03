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
 * the two flows that load OpenFreeMap for real (the attribution, and the place
 * names that make way for the faces). With `MAP_SHOTS=<dir>` the second one
 * leaves screenshots there, with and without the obstacles.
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

/** With `MAP_SHOTS=<dir>` the label flow leaves screenshots there; the names' fade (300 ms) is let finish. */
async function mapShot(page: Page, name: string) {
  if (!process.env.MAP_SHOTS) return
  // The dev server's Nuxt DevTools bar is no part of the app.
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${process.env.MAP_SHOTS}/${name}.png` })
}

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

const LABELS = ['label-city', 'label-town', 'label-village']
const OBSTACLES = 'trappist-faces'

type MapWindow = { __trappistMap?: import('maplibre-gl').Map }

/** Moves the camera through the dev hook and waits until MapLibre has drawn and placed everything. */
async function jump(page: Page, center: [number, number], zoom: number) {
  await page.evaluate(
    ({ center, zoom }) =>
      new Promise<void>((resolve) => {
        const map = (window as MapWindow).__trappistMap!
        map.jumpTo({ center, zoom })
        map.triggerRepaint()
        map.once('idle', () => resolve())
      }),
    { center, zoom },
  )
}

/** Waits for the map to have nothing left to load or place. */
async function idle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = (window as MapWindow).__trappistMap!
        map.triggerRepaint()
        map.once('idle', () => resolve())
      }),
  )
}

/**
 * The place names MapLibre has placed within a marker's box (faces and clusters on screen), and how
 * many it has placed in all. A symbol query answers with the boxes of the placed labels themselves.
 */
async function labelsUnderFaces(page: Page) {
  return page.evaluate((layers) => {
    const map = (window as MapWindow).__trappistMap!
    const frame = map.getContainer().getBoundingClientRect()
    const markers = [...document.querySelectorAll('[data-testid="karte.marker"], [data-testid="karte.markerMe"], [data-testid="karte.cluster"]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.right > frame.left && r.left < frame.right && r.bottom > frame.top && r.top < frame.bottom)
    const under = new Set<string>()
    for (const r of markers) {
      const box: [[number, number], [number, number]] = [
        [r.left - frame.left, r.top - frame.top],
        [r.right - frame.left, r.bottom - frame.top],
      ]
      for (const f of map.queryRenderedFeatures(box, { layers })) under.add(String(f.properties.name))
    }
    // The chips floating over the top of the map count as well.
    for (const el of document.querySelectorAll('[data-testid="karte.filterAll"], [data-testid="karte.filter"]')) {
      const r = el.getBoundingClientRect()
      if (r.right <= frame.left || r.left >= frame.right) continue
      const box: [[number, number], [number, number]] = [
        [Math.max(r.left, frame.left) - frame.left, r.top - frame.top],
        [Math.min(r.right, frame.right) - frame.left, r.bottom - frame.top],
      ]
      for (const f of map.queryRenderedFeatures(box, { layers })) under.add(`chip: ${String(f.properties.name)}`)
    }
    return { under: [...under], placed: map.queryRenderedFeatures({ layers }).length, markers: markers.length }
  }, LABELS)
}

/** The obstacles on screen against the markers on screen: each face and cluster has its one, in its middle. */
async function obstaclesMatchMarkers(page: Page) {
  return page.evaluate((layer) => {
    const map = (window as MapWindow).__trappistMap!
    const frame = map.getContainer().getBoundingClientRect()
    const centres = [...document.querySelectorAll('[data-testid="karte.marker"], [data-testid="karte.markerMe"], [data-testid="karte.cluster"]')]
      .map((el) => el.getBoundingClientRect())
      .map((r) => ({ x: r.left + r.width / 2 - frame.left, y: r.top + r.height / 2 - frame.top }))
      .filter((c) => c.x >= 0 && c.x <= frame.width && c.y >= 0 && c.y <= frame.height)
    const obstacles = map
      .queryRenderedFeatures({ layers: [layer] })
      .map((f) => map.project((f.geometry as { coordinates: [number, number] }).coordinates))
      .filter((o) => o.x >= 0 && o.x <= frame.width && o.y >= 0 && o.y <= frame.height)
    const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 2
    const matched =
      centres.every((c) => obstacles.some((o) => near(o, c))) && obstacles.every((o) => centres.some((c) => near(o, c)))
    return { matched, markers: centres.length, obstacles: obstacles.length }
  }, OBSTACLES)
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

  // MapLibre cannot see HTML markers, so every face and cluster stands on the map as an invisible
  // obstacle above the place names (components/map/obstacles.ts), and a name that would lie under
  // a face is left out. Checked on the real tiles, where the seed's members live in city centres.
  test('place names never lie under a face, and come back when the face is gone', async ({ page }) => {
    test.setTimeout(120_000)
    await openKarte(page)
    await expect(page.getByTestId('karte.canvas')).toHaveClass(/opacity-100/)
    const cities: [string, [number, number]][] = [
      ['leipzig', [12.3731, 51.3397]],
      ['hamburg', [9.9937, 53.5511]],
      ['berlin', [13.405, 52.52]],
    ]
    const hiddenUnder: string[] = []
    for (const zoom of [7, 10]) {
      for (const [city, center] of cities) {
        await jump(page, center, zoom)
        // The faces are folded anew for this zoom and the obstacles moved with them.
        await expect.poll(async () => (await obstaclesMatchMarkers(page)).matched).toBe(true)
        await idle(page)
        await expect
          .poll(async () => {
            const { under, placed, markers } = await labelsUnderFaces(page)
            return { under, some: placed > 0 && markers > 0 }
          })
          .toEqual({ under: [], some: true })
        await mapShot(page, `map-z${zoom}-${city}-after`)

        // Without the obstacles the same view has names under the faces: the check above means something.
        await page.evaluate((layer) => (window as MapWindow).__trappistMap!.setLayoutProperty(layer, 'visibility', 'none'), OBSTACLES)
        await idle(page)
        hiddenUnder.push(...(await labelsUnderFaces(page)).under)
        await mapShot(page, `map-z${zoom}-${city}-before`)
        await page.evaluate((layer) => (window as MapWindow).__trappistMap!.setLayoutProperty(layer, 'visibility', 'visible'), OBSTACLES)
        await idle(page)
      }
    }
    expect(hiddenUnder).toEqual(expect.arrayContaining(['Leipzig', 'Hamburg', 'Berlin']))
    await page.getByTestId('karte.filterAll').scrollIntoViewIfNeeded()
    await mapShot(page, 'map-floating-chips')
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
      // Rounded: the box lands on sub-pixel positions (43.99998 seen), still a 44 px target.
      expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44)
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44)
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

    test('keeps an invisible obstacle under every face and cluster, through zoom and the filter', async ({ page }) => {
      await openKarte(page)
      const check = async () => {
        await expect
          .poll(async () => {
            const { matched, markers, obstacles } = await obstaclesMatchMarkers(page)
            return matched && markers > 0 && obstacles === markers
          })
          .toBe(true)
      }
      await check()
      // Berlin's cluster opens up: two faces, two obstacles.
      await page.locator('[data-testid="karte.cluster"][aria-label*="Johanna Krüger"]').click()
      await expect(marker(page, 'Mira Hoffmann, Berlin')).toBeVisible()
      await check()
      // Back to the whole country, and the filter takes faces away and brings them back.
      await jump(page, [10.45, 51.17], 5.5)
      await page.getByTestId('karte.filter').filter({ hasText: 'Wintermärchen im Allgäu' }).click()
      await check()
      await page.getByTestId('karte.filterAll').click()
      await check()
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

    // MOTION.md "Settle": a tapped face's sheet rises from below, it is not just there.
    test('a tapped face\'s sheet rises in from below', async ({ page }) => {
      await openKarte(page)
      await page.evaluate(() => {
        const samples: { t: number; top: number }[] = []
        ;(window as { __sheetTops?: typeof samples }).__sheetTops = samples
        const tick = () => {
          const el = document.querySelector('[data-testid="member.sheet"]')
          if (el) samples.push({ t: performance.now(), top: el.getBoundingClientRect().top })
          if (samples.length < 60) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await marker(page, LENA.label).click()
      await expect(page.getByTestId('member.name')).toHaveText('Lena Schmidt')
      await expect.poll(() => page.evaluate(() => (window as { __sheetTops?: unknown[] }).__sheetTops!.length)).toBe(60)
      const samples = await page.evaluate(() => (window as { __sheetTops?: { t: number; top: number }[] }).__sheetTops!)
      const first = samples[0]!
      const settled = samples.at(-1)!.top
      // Its first frame is well below where it comes to rest, and it moves over the first 200 ms.
      expect(first.top).toBeGreaterThan(settled + 50)
      const early = new Set(samples.filter((s) => s.t - first.t <= 200).map((s) => Math.round(s.top)))
      expect(early.size).toBeGreaterThanOrEqual(3)
      // It only rises: no frame lower than the one before.
      for (let i = 1; i < samples.length; i++) expect(samples[i]!.top).toBeLessThanOrEqual(samples[i - 1]!.top + 0.5)

      // And it leaves downwards over `exit`, not at once.
      await page.evaluate(() => {
        const samples: { top: number; opacity: number }[] = []
        ;(window as { __sheetLeaving?: typeof samples }).__sheetLeaving = samples
        const tick = () => {
          const el = document.querySelector('[data-testid="member.sheet"]')
          if (!el) return
          samples.push({ top: el.getBoundingClientRect().top, opacity: Number(getComputedStyle(el).opacity) })
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('member.sheet')).toHaveCount(0)
      const leaving = await page.evaluate(() => (window as { __sheetLeaving?: { top: number; opacity: number }[] }).__sheetLeaving!)
      expect(leaving.length).toBeGreaterThanOrEqual(4)
      expect(leaving.at(-1)!.top).toBeGreaterThan(leaving[0]!.top + 50)
      expect(leaving.at(-1)!.opacity).toBeLessThan(0.9)

      // With MAP_SHOTS: the rise again, slowed down tenfold, as a frame sequence.
      if (process.env.MAP_SHOTS) {
        await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
        await page.evaluate(() => {
          // Every animation that starts from now on runs at a tenth of its speed.
          const original = Element.prototype.animate
          Element.prototype.animate = function (...args: Parameters<typeof original>) {
            const animation = original.apply(this, args)
            animation.playbackRate = 0.1
            return animation
          }
        })
        await marker(page, LENA.label).click()
        await page.getByTestId('member.sheet').waitFor()
        for (let i = 0; i < 6; i++) {
          await page.screenshot({ path: `${process.env.MAP_SHOTS}/sheet-rise-${i}.png` })
          await page.waitForTimeout(450)
        }
      }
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
