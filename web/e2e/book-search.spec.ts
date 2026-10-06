import { mkdirSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { booksOf, landscapePng, signUpThroughScreens, stubGeoapify } from './support/wizard'

/**
 * The book search in every book list (docs/parity.md, "Buchsuche"): typing a
 * title opens suggestions (cover, title, author, year) under the field; picking
 * one fills title and author; anything else stays as typed. The function
 * `books` is stubbed in the browser (its real sources never answer a test: the
 * function itself is tested against a stub in web/tests/books.test.ts); the
 * rest — wizard, Profil bearbeiten, storing — is the real thing.
 *
 * With `BOOKS_SHOTS=<dir>` the flows leave screenshots there, taken at a
 * height the iPhone has left above its keyboard.
 */

const SHOTS = process.env.BOOKS_SHOTS
/** An iPhone 15 with the keyboard up: 393 wide, about 480 of the page left to see. */
const KEYBOARD_VIEW = { width: 393, height: 480 }

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

const LEGEND = [
  { title: 'I Am Legend', author: 'Richard Matheson', year: 1954, cover: 'https://is1-ssl.mzstatic.com/image/thumb/a/legend.jpg/120x180bb.jpg' },
  { title: 'Ich bin Legende', author: 'Richard Matheson', year: 1954, cover: 'https://covers.openlibrary.org/b/id/1-M.jpg' },
  { title: 'I Am Legend and Other Stories', author: 'Richard Matheson', year: 1970, cover: null },
]
const PIRANESI = [{ title: 'Piranesi', author: 'Susanna Clarke', year: 2020, cover: 'https://is1-ssl.mzstatic.com/image/thumb/b/piranesi.jpg/120x180bb.jpg' }]

/** The function `books`, answered in the browser: what was asked, in order. */
async function stubBooks(page: Page): Promise<{ queries: string[]; covers: string[] }> {
  const asked = { queries: [] as string[], covers: [] as string[] }
  const cover = landscapePng(120, 180).buffer
  await page.route('**/functions/v1/books**', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
    if (request.method() === 'GET') {
      asked.covers.push(new URL(request.url()).searchParams.get('cover') ?? '')
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: cover })
    }
    const q = String(request.postDataJSON()?.q ?? '')
    asked.queries.push(q)
    const items = /^i(ch)? (am|bin) leg/i.test(q) ? LEGEND : /^pira/i.test(q) ? PIRANESI : []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items }) })
  })
  return asked
}

async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

/** Her books of a kind with their authors, over SQL. */
async function storedBooks(id: string, kind: 'top' | 'hate' | 'sub') {
  return sql<{ title: string; author: string | null }>(
    'select title, author from public.books where profile_id = $1 and kind = $2 order by position',
    [id, kind],
  )
}

test('wizard Top 3: "I am Leg" suggests the book, a tap fills title and author, free text stays', async ({ page }) => {
  const asked = await stubBooks(page)
  await stubGeoapify(page)
  const email = await signUpThroughScreens(page, 'e2e-books-wizard')
  await page.goto('/profil/assistent')
  await step(page, 'about')
  await page.getByTestId('wizardAbout.name').fill('Lea Legende')
  await page.getByTestId('wizardAbout.birthDate').fill('1990-02-02')
  await page.getByTestId('wizardAbout.city').fill('Freib')
  await page.getByTestId('wizardAbout.cityResult').filter({ hasText: 'Freiburg im Breisgau' }).click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'weekends-genre')
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')

  // The keyboard is up: about 480 px of the page are left.
  await page.setViewportSize(KEYBOARD_VIEW)
  const titles = page.getByTestId('wizardTop.title')
  const authors = page.getByTestId('wizardTop.author')
  const first = titles.first()

  // One character asks nothing; typing in a hurry asks once, after the pause.
  await first.pressSequentially('I', { delay: 40 })
  await page.waitForTimeout(400)
  expect(asked.queries).toEqual([])
  await first.pressSequentially(' am Leg', { delay: 60 })
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  const options = page.getByTestId('wizardTop.titleSuggestion')
  await expect(options).toHaveCount(3)
  expect(asked.queries).toEqual(['I am Leg'])
  await expect(options.first()).toContainText('I Am Legend')
  await expect(options.first()).toContainText('Richard Matheson · 1954')
  await expect(options.first()).toHaveAttribute('aria-label', 'I Am Legend, von Richard Matheson, 1954')
  // Covers come through our function, never from Apple's or Open Library's hosts.
  await expect(page.getByTestId('wizardTop.titleSuggestionCover')).toHaveCount(2)
  expect(asked.covers.sort()).toEqual([LEGEND[1]!.cover, LEGEND[0]!.cover].sort())
  // Not under the keyboard: the list ends inside what is left of the page.
  const box = await page.getByTestId('wizardTop.titleSuggestions').first().boundingBox()
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(KEYBOARD_VIEW.height + 1)
  await shot(page, 'wizard-top-vorschlaege')

  await options.first().click()
  await expect(first).toHaveValue('I Am Legend')
  await expect(authors.first()).toHaveValue('Richard Matheson')
  await expect(first).toHaveAttribute('aria-expanded', 'false')
  await expect(options).toHaveCount(0)

  // The keyboard way: Arrow down twice, Return takes the second.
  const second = titles.nth(1)
  await second.pressSequentially('Ich bin Leg', { delay: 30 })
  await expect(page.getByTestId('wizardTop.titleSuggestion')).toHaveCount(3)
  await second.press('ArrowDown')
  await second.press('ArrowDown')
  await expect(second).toHaveAttribute('aria-activedescendant', /option-1$/)
  await expect(page.getByTestId('wizardTop.titleSuggestion').nth(1)).toHaveAttribute('aria-selected', 'true')
  await second.press('Enter')
  await expect(second).toHaveValue('Ich bin Legende')
  await expect(authors.nth(1)).toHaveValue('Richard Matheson')

  // A book nobody knows: said so, and kept as typed.
  const third = titles.nth(2)
  await third.pressSequentially('Mein Lieblingsheft', { delay: 20 })
  await expect(page.getByTestId('wizardTop.titleNone')).toHaveText('Nichts gefunden. Du kannst den Titel einfach so eintragen.')
  await shot(page, 'wizard-top-nichts-gefunden')
  await third.press('Escape')
  await expect(page.getByTestId('wizardTop.titleSuggestions')).toHaveCount(0)
  await expect(third).toHaveValue('Mein Lieblingsheft')

  await page.setViewportSize({ width: 393, height: 852 })
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')
  await expect.poll(() => booksOf(email, 'top')).toEqual(['I Am Legend', 'Ich bin Legende', 'Mein Lieblingsheft'])
  const [{ id }] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  expect(await storedBooks(id, 'top')).toEqual([
    { title: 'I Am Legend', author: 'Richard Matheson' },
    { title: 'Ich bin Legende', author: 'Richard Matheson' },
    { title: 'Mein Lieblingsheft', author: null },
  ])
})

test('Profil bearbeiten: the same search in Top 3 and in the SuB-Leichen; nothing found still saves', async ({ page }) => {
  const member = await signUpMember('Pia Piranesi')
  await completeMember(member)
  const asked = await stubBooks(page)
  await signInWithSession(page, member)

  await page.goto('/profil/bearbeiten/top')
  await expect(page.getByTestId('wizard.next')).toHaveText('Speichern')
  await page.setViewportSize(KEYBOARD_VIEW)
  const second = page.getByTestId('wizardTop.title').nth(1)
  await second.pressSequentially('Pira', { delay: 40 })
  const option = page.getByTestId('wizardTop.titleSuggestion')
  await expect(option).toHaveCount(1)
  await expect(option).toContainText('Susanna Clarke · 2020')
  await shot(page, 'bearbeiten-top-vorschlag')
  await option.click()
  await expect(second).toHaveValue('Piranesi')
  await expect(page.getByTestId('wizardTop.author').nth(1)).toHaveValue('Susanna Clarke')
  // Free text in the third row, the search offers nothing.
  await page.getByTestId('wizardTop.title').nth(2).pressSequentially('Tagebuch 1998', { delay: 15 })
  await expect(page.getByTestId('wizardTop.titleNone')).toBeVisible()
  await page.setViewportSize({ width: 393, height: 852 })
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect
    .poll(() => storedBooks(member.id, 'top'))
    .toEqual([
      { title: 'Middlemarch', author: 'George Eliot' },
      { title: 'Piranesi', author: 'Susanna Clarke' },
      { title: 'Tagebuch 1998', author: null },
    ])

  // SuB-Leichen: the same field.
  await page.goto('/profil/bearbeiten/more')
  const sub = page.getByTestId('wizardMore.sub.title').first()
  await sub.pressSequentially('I am Leg', { delay: 30 })
  await expect(page.getByTestId('wizardMore.sub.titleSuggestion')).toHaveCount(3)
  await page.getByTestId('wizardMore.sub.titleSuggestion').first().click()
  await expect(sub).toHaveValue('I Am Legend')
  await expect(page.getByTestId('wizardMore.sub.author').first()).toHaveValue('Richard Matheson')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect.poll(() => storedBooks(member.id, 'sub')).toEqual([{ title: 'I Am Legend', author: 'Richard Matheson' }])
  expect(asked.queries).toEqual(['Pira', 'Tagebuch 1998', 'I am Leg'])
})
