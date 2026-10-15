import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { NO_HANDLES, NO_MORE } from '../app/data/more'
import { createProfile } from '../app/data/profile'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

/**
 * „Würde gern mal leben in“ and „Empfiehlt jedem“ (r10-profile-fields-2): 390 × 844 in Papier and Blau into
 * PROFILE_FIELDS_SHOTS — the profile's top rows with the dream city, the recommendation card, what a tap on another
 * member's card opens, Profil bearbeiten with both rows, the dream city's sheet, the recommendation's sheet and the
 * book search. The cover comes from Open Library through a stubbed route, and the book search too (the stack serves
 * no Edge Functions). A script, not a test (run: playwright test -c playwright.guide.config.ts profile-fields-shots).
 */
const OUT = process.env.PROFILE_FIELDS_SHOTS || '/tmp/profile-fields-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

const COVER_PATH = 'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3.jpg'

async function stub(page: Page, cover: Buffer) {
  await page.route('**/storage/v1/object/public/covers/books/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: cover }),
  )
  await page.route('**/functions/v1/books**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const body = route.request().postDataJSON() as { q?: string; store?: string } | null
    if (body?.store) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ cover: COVER_PATH }) })
    return route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          { title: 'Homo faber', author: 'Max Frisch', year: 1957, cover: 'https://example.test/homo.jpg', isbn: '9783518368541', blurb: 'Walter Faber, Ingenieur und Technikgläubiger, begegnet auf einer Schiffsreise einer jungen Frau.' },
          { title: 'Mein Name sei Gantenbein', author: 'Max Frisch', year: 1964, cover: null, isbn: null, blurb: null },
        ],
      }),
    })
  })
}

test('profile fields shots', async ({ browser }) => {
  test.setTimeout(300_000)
  const cover = Buffer.from(await (await fetch('https://covers.openlibrary.org/b/id/116218-L.jpg')).arrayBuffer())
  const mara = await signUpMember('Mara Lindner')
  const berit = await signUpMember('Berit Kaiser')
  const neu = await signUpMember('Nele Neu')
  await completeMember(mara, { bio: 'Ich lese im Zug, in der Badewanne und manchmal im Stehen.' })
  await completeMember(berit)
  await completeMember(neu)

  const profile = createProfile(mara.client)
  await profile.setJob('Buchhändlerin')
  const more = await profile.saveMore({
    ...NO_MORE,
    ...NO_HANDLES,
    subBooks: [],
    screens: [],
    readingLanguage: 'de',
    drinks: ['tee'],
    hobbies: ['schwimmen'],
    pets: ['cat'],
    emojis: ['🌊', '📚'],
    dreamCity: 'Lissabon',
    recommend: { title: 'Homo faber', author: 'Max Frisch', isbn: '9783518368541', blurb: 'Walter Faber, Ingenieur und Technikgläubiger, begegnet auf einer Schiffsreise einer jungen Frau.', note: 'Ein dünnes Buch, über das ich seit Jahren nachdenke. Lies es im Zug und sag mir, was du denkst.' },
  })
  if (more.error) throw new Error(more.error)
  await sql('update public.recommended_books set cover = $2 where profile_id = $1', [mara.id, COVER_PATH])

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
    await stub(page, cover)
    let on: Page = page
    const shot = (name: string) => on.screenshot({ path: join(OUT, `${theme}-${name}.png`) })
    const settle = () => new Promise((resolve) => setTimeout(resolve, 800))

    // Mein Profil: the top of it with the facts, then the card.
    await signInWithSession(page, mara)
    await page.goto('/profil')
    await expect(page.getByTestId('profile.dreamCity')).toHaveText('Lissabon')
    await settle()
    await shot('1-profil-oben')
    await expect(page.getByTestId('profile.recommendTitle')).toHaveText('Homo faber')
    await page.getByTestId('profile.recommend').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await settle()
    await shot('2-profil-empfehlung')

    // Profil bearbeiten: both rows, then the sheets.
    await page.goto('/profil/bearbeiten')
    await expect(page.getByTestId('profileEdit.dreamcity')).toBeVisible()
    await page.getByTestId('profileEdit.dreamcity').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await settle()
    await shot('3-bearbeiten-stadt')
    await page.getByTestId('profileEdit.recommend').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await settle()
    await shot('4-bearbeiten-buch')
    await page.getByTestId('profileEdit.dreamcity').click()
    await expect(page.getByTestId('profileEdit.sheet.dreamCity')).toBeVisible()
    await settle()
    await shot('5-sheet-stadt')
    await page.getByTestId('profileEdit.sheet').getByRole('button', { name: 'Abbrechen' }).click()
    await page.waitForTimeout(500)
    await page.getByTestId('profileEdit.recommend').click()
    await expect(page.getByTestId('profileEdit.sheet.recommend.book')).toBeVisible()
    await settle()
    await shot('6-sheet-buch')
    await page.getByTestId('profileEdit.sheet.recommend.change').click()
    await page.getByTestId('profileEdit.sheet.recommend.titleQuery').fill('Homo faber')
    await expect(page.getByTestId('profileEdit.sheet.recommend.titleSuggestion').first()).toBeVisible()
    await settle()
    await shot('7-buchsuche')
    await context.close()

    // Another member's view: the sheet of Mara, a tap on the card, the book sheet.
    const other = await browser.newContext({ ...test.info().project.use })
    const view = await other.newPage()
    await view.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
    await stub(view, cover)
    await signInWithSession(view, berit)
    on = view
    await view.goto(`/feed?mitglied=${mara.id}`)
    await expect(view.getByTestId('profile.recommendCard')).toBeAttached()
    // The sheet opens at medium: a finger up on its content lifts it to large (touch events by hand, as e2e/sheet.spec.ts).
    const box = (await view.getByTestId('member.scroll').boundingBox())!
    await view.evaluate(
      async ({ x, y, dy }) => {
        const target = document.elementFromPoint(x, y)!
        const fire = (type: string, py: number) => {
          const point = [{ identifier: 1, clientX: x, clientY: py, target }]
          const event = new Event(type, { bubbles: true, cancelable: true })
          const touches = type === 'touchend' ? [] : point
          Object.defineProperties(event, { touches: { value: touches }, targetTouches: { value: touches }, changedTouches: { value: point } })
          target.dispatchEvent(event)
        }
        fire('touchstart', y)
        for (let i = 1; i <= 16; i++) {
          await new Promise((resolve) => setTimeout(resolve, 16))
          fire('touchmove', y + (dy * i) / 16)
        }
        await new Promise((resolve) => setTimeout(resolve, 16))
        fire('touchend', y + dy)
      },
      { x: box.x + box.width / 2, y: box.y + 140, dy: -700 },
    )
    await expect(view.getByTestId('member.sheet')).toHaveAttribute('data-detent', 'large')
    await settle()
    await view.getByTestId('profile.recommendCard').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await settle()
    await shot('8-mitglied-empfehlung')
    await view.getByTestId('profile.recommendCard').click()
    await expect(view.getByTestId('book.sheet')).toBeVisible()
    await settle()
    await shot('9-mitglied-buchblatt')
    await other.close()
  }

  // Her own profile while she has recommended nothing: the dashed place.
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, neu)
  await page.goto('/profil')
  await expect(page.getByTestId('profile.addRecommend')).toBeVisible()
  await context.close()
})
