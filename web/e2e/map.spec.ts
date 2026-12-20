import { expect, test, type Page } from '@playwright/test'
import { ownPin } from './support/karte'
import { emailCooldown, mailCount, readMailedCode, sleep, sql } from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * Karte for a complete profile (SPEC.md §4.3, #10, #11, #12, #13, #14), as the seeded dev
 * account (dev@trappist.local, Leipzig) sees the twelve demo members of
 * supabase/seed.sql. Other runs leave test members behind (most of them in
 * Freiburg), so the flow looks at demo members who live alone in their city.
 *
 * One journey: she signs in through the screens and the mailed code, sees the faces, narrows
 * the map to one weekend (kept across tabs and a reload), opens a face's sheet and sends a request
 * from it (asked, kept, taken back), and opens another member's sheet by its link (?mitglied=):
 * her tiles, never a phone number, a book on it in the viewer. The tiles are answered locally
 * (empty land): the map's own rules are Vitest's (tests/map-helpers.test.ts for clusters, the
 * filter, the style and the obstacles under the faces; tests/map-store.test.ts for a failed load and
 * being alone), what a sheet shows of a member and never a phone number are tests/members.test.ts
 * and supabase/tests/phones_test.sql, the drag of the sheet is tests/sheet-drag.test.ts, the
 * book app's link is tests/book-links.test.ts, a request's rules are tests/connection-rules.test.ts.
 * This flow is the only one that signs the seeded dev account in.
 */

const DEV = 'dev@trappist.local'

/** de000000-0000-4000-8000-0000000000NN, the seed's ids (01 is the dev account). */
const seedId = (n: number) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LENA = { id: seedId(5), label: 'Lena Schmidt, München', at: [11.58, 48.14] }
const IDA = { id: seedId(13), label: 'Ida Lehmann, Nürnberg', at: [11.08, 49.45] }
const HELENA = { id: seedId(11), label: 'Helena Richter, Heidelberg', at: [8.69, 49.4] }
const KATHARINA = { id: seedId(8), label: 'Katharina Fischer, Dresden', at: [13.74, 51.05] }
const PAULA = { id: seedId(10), label: 'Paula Neumann, Bremen', at: [8.81, 53.08] }

/**
 * Signs the dev account in through the form. Another checkout may be signing her in at the same moment: the code request can then be refused for
 * coming too soon after theirs, or a newer code can replace hers. Either way: wait, then try again.
 */
async function signIn(page: Page) {
  await seedFeatureIntroSeen(page, seedId(1))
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

test('Karte: faces, one weekend kept across tabs, a request from a sheet, a sheet from its link', async ({ page }) => {
  // Signing in may have to wait out the email cooldown of a parallel sign-in of the same account.
  test.setTimeout(120_000)
  await stubTiles(page)
  await signIn(page)

  // ---- the faces
  await expect(ownPin(page)).toBeVisible()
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

  // ---- one weekend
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

  // Karte stays in memory (definePageMeta keepalive): going to Friends and back keeps the same map, at the
  // same place and zoom, and the choice.
  const canvas = page.getByTestId('karte.canvas')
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
  const after = await camera()
  expect(after.zoom).toBeCloseTo(before.zoom, 3)
  expect(after.lng).toBeCloseTo(before.lng, 3)
  expect(after.lat).toBeCloseTo(before.lat, 3)
  await expect(ownPin(page)).toBeVisible()
  await expect(winter).toHaveAttribute('aria-pressed', 'true')

  // A reload keeps the choice too.
  await page.reload()
  await expect(ownPin(page)).toBeVisible()
  await expect(winter).toHaveAttribute('aria-pressed', 'true')
  await expect(marker(page, LENA.label)).toBeVisible()
  await expect(marker(page, IDA.label)).toHaveCount(0)
  await page.getByTestId('karte.filterAll').click()
  await expect(marker(page, IDA.label)).toBeVisible()

  // ---- a face opens her sheet, and a request goes out from it
  // Withdrawn again at the end, so the seed's states stay as they are.
  await marker(page, LENA.label).click()
  await expect(page.getByTestId('member.sheet')).toBeVisible()
  await expect(page.getByTestId('member.name')).toHaveText('Lena Schmidt')
  const actions = page.getByTestId('member.actions')
  await expect(actions).toHaveAttribute('data-state', 'none')

  await page.getByTestId('member.connect').click()
  await expect(actions).toHaveAttribute('data-state', 'requested')
  await expect(page.getByTestId('member.requestedButton')).toHaveText('Angefragt')

  // Without a drag (WCAG 2.5.7): a screen reader and a keyboard grow the sheet and close it with a button each.
  const opened = page.getByTestId('member.sheet')
  await expect(opened).toHaveAttribute('data-detent', 'medium')
  await page.getByTestId('member.expand').focus()
  await page.keyboard.press('Enter')
  await expect(opened).toHaveAttribute('data-detent', 'large')
  await expect(page.getByTestId('member.expand')).toHaveAttribute('aria-expanded', 'true')
  await page.getByTestId('member.expand').press('Enter')
  await expect(opened).toHaveAttribute('data-detent', 'medium')

  // Still requested after the sheet is closed and the face tapped again: it reached the database.
  await page.getByTestId('member.dismiss').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('member.sheet')).toHaveCount(0)
  await expect(page).toHaveURL(/\/karte$/)
  await marker(page, LENA.label).click()
  await expect(actions).toHaveAttribute('data-state', 'requested')

  // First tap asks, "Behalten" keeps the request; the second time it is withdrawn.
  await page.getByTestId('member.requestedButton').click()
  await expect(actions).toHaveAttribute('data-state', 'withdraw')
  await expect(page.getByTestId('member.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
  await page.getByTestId('member.withdrawKeep').click()
  await expect(actions).toHaveAttribute('data-state', 'requested')
  await page.getByTestId('member.requestedButton').click()
  await page.getByTestId('member.withdrawConfirm').click()
  await expect(actions).toHaveAttribute('data-state', 'none')
  await expect(page.getByTestId('member.connect')).toBeVisible()
  // The screen did not wait for the database; the database follows.
  await expect
    .poll(async () => {
      const [{ n }] = await sql<{ n: string }>(
        `select count(*) as n from public.connections where requester_id = $1 and addressee_id = $2 and status = 'pending'`,
        [seedId(1), LENA.id],
      )
      return Number(n)
    })
    .toBe(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('member.sheet')).toHaveCount(0)

  // ---- a sheet from its link (?mitglied=), as the map opens it
  const [clara] = await sql<{ id: string }>("select id from auth.users where email = 'clara@trappist.local'")
  await page.goto(`/karte?mitglied=${clara!.id}`)
  const sheet = page.getByTestId('member.sheet')
  await expect(sheet).toBeVisible()
  // Skeleton first or content at once; either way the member arrives.
  await expect(page.getByTestId('member.name')).toHaveText('Clara Weber')
  // Her exact age, as the database counts it (`public.age_from`, the function the sheet reads): it
  // moves with the calendar, so it is read, not written down — and read on the German day, which is
  // the day the app counts from. `age(birth_date)` alone counts from the *session's* day, and a CI
  // stack's session runs in UTC: on her birthday between 00:00 and 02:00 German time that read one
  // year less than the sheet showed (release run 38184876904: „30 · Hamburg“ against her 31).
  const [{ age }] = await sql<{ age: number }>(
    "select extract(year from age((now() at time zone 'Europe/Berlin')::date, birth_date))::int as age from public.profiles where id = $1",
    [clara!.id],
  )
  // Age, birthday (day and month, never the year) and town in one mono line.
  await expect(page.getByTestId('member.meta')).toContainText(String(age))
  await expect(page.getByTestId('member.meta')).toContainText('Hamburg')
  await expect(page.getByTestId('member.birthday')).toHaveAttribute('aria-label', /^Geburtstag \d{1,2}\. \p{L}+$/u)
  await expect(page.getByTestId('profile.initials')).toHaveText('CW')

  // The same head and body as Mein Profil: her words, the facts, her Top 3, Hat mir nicht gefallen;
  // and what the two share (`shared_with()`), which her own profile never shows.
  await expect(page.getByTestId('profile.about')).toContainText('Lese am liebsten an der Elbe')
  // Her weekend is a Volume (the seed's second), never its title.
  await expect(page.getByTestId('profile.weekends')).toContainText('Volume 2')
  await expect(page.getByTestId('profile.weekends')).not.toContainText('Meeresrauschen')
  await expect(page.getByTestId('profile.genres')).toContainText('Literarische Fiktion')
  await expect(page.getByTestId('profile.books')).toContainText('Middlemarch')
  await expect(page.getByTestId('profile.hate')).toContainText('Ulysses')
  await expect(page.getByTestId('profile.shared')).toContainText('Was euch verbindet')

  // Opens at medium; nothing of her account or a phone number is in it.
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  const text = (await sheet.innerText()).toLowerCase()
  for (const word of ['telefon', 'nummer', 'tel:']) expect(text).not.toContain(word)
  expect(await sheet.locator('a[href^="tel:"]').count()).toBe(0)

  // A book on her sheet opens the book's sheet; „Fertig“ leaves the member sheet standing.
  const book = page.getByTestId('profile.top').first()
  await book.scrollIntoViewIfNeeded()
  await book.click()
  await expect(page.getByTestId('book.sheet')).toBeVisible()
  await expect(page.getByTestId('book.title')).toHaveText('Middlemarch')
  await expect(page.getByTestId('book.open')).toHaveAttribute('target', '_blank')
  await expect(page.getByTestId('book.open')).toHaveAttribute('rel', /noopener/)
  await page.getByTestId('book.sheet.action').click()
  await expect(page.getByTestId('book.sheet')).toBeHidden()
  await expect(sheet).toBeVisible()

  // Esc closes it and takes the query away; the tab behind is still Karte.
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(page).toHaveURL(/\/karte$/)
  await expect(sheet).toHaveCount(0)
})
