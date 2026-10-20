import { expect, test, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { landscapePng, profileOf } from './support/wizard'
import { DUNE, FLEABAG, pickScreen, stubScreens } from './support/screens'

/**
 * Profil bearbeiten and Mein Profil, one member, one journey (docs/parity.md, "Buchsuche"; #40):
 *
 * 1. The book search in every book list: a tap on a place opens the search palette; typing a title
 *    brings suggestions (cover, title, author, year) above the query; picking one fills title and author
 *    (there is no author field: the place shows it); anything else is taken as typed. The function
 *    `books` is stubbed in the browser (its real sources never answer a test: the function itself is
 *    tested against a stub in tests/books.test.ts, the stream in tests/book-search-stream.test.ts);
 *    the rest, Profil bearbeiten and storing, is the real thing.
 * 2. Profil bearbeiten never waits (like the wizard): a row's sheet „Sichern“ checks the field on the
 *    device, queues the write, the profile shows it at once. With no connection it says it will save once
 *    she is back, and the edit goes out after. How slow writes and refused edits behave, and the old
 *    section addresses, are rules (tests/save-queue.test.ts, tests/profile-edit.test.ts,
 *    tests/profile-rules.test.ts).
 */

const OFFLINE_LINE = 'Wird gespeichert, sobald du wieder online bist.'

/** An iPhone 15 with the keyboard up: 393 wide, about 480 of the page left to see. */
const KEYBOARD_VIEW = { width: 393, height: 480 }

const LEGEND = [
  { title: 'I Am Legend', author: 'Richard Matheson', year: 1954, cover: 'https://is1-ssl.mzstatic.com/image/thumb/a/legend.jpg/120x180bb.jpg' },
  { title: 'Ich bin Legende', author: 'Richard Matheson', year: 1954, cover: 'https://covers.openlibrary.org/b/id/1-M.jpg' },
  { title: 'I Am Legend and Other Stories', author: 'Richard Matheson', year: 1970, cover: null },
]
const PIRANESI = [{ title: 'Piranesi', author: 'Susanna Clarke', year: 2020, cover: 'https://is1-ssl.mzstatic.com/image/thumb/b/piranesi.jpg/120x180bb.jpg' }]

/** The function `books`, answered in the browser: what was asked, in order. */
async function stubBooks(page: Page): Promise<{ queries: string[]; covers: string[]; kept: string[] }> {
  const asked = { queries: [] as string[], covers: [] as string[], kept: [] as string[] }
  const cover = landscapePng(120, 180).buffer
  await page.route('**/functions/v1/books**', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
    if (request.method() === 'GET') {
      asked.covers.push(new URL(request.url()).searchParams.get('cover') ?? '')
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: cover })
    }
    const body = request.postDataJSON() ?? {}
    // The covers of a whole list in one call (web/AGENTS.md, "Edge Function calls"): one base64 picture per cover asked, in order.
    if (Array.isArray(body.covers)) {
      asked.covers.push(...body.covers.map(String))
      const image = Buffer.from(cover).toString('base64')
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ covers: body.covers.map(() => image) }) })
    }
    // Saving a picked suggestion asks the function to keep its cover (`store`): no search.
    if (body.store) {
      asked.kept.push(String(body.store))
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cover: null }) })
    }
    const q = String(body.q ?? '')
    asked.queries.push(q)
    const items = /^i(ch)? (am|bin) leg/i.test(q) ? LEGEND : /^pira/i.test(q) ? PIRANESI : []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items }) })
  })
  return asked
}

/** Her books of a kind with their authors, over SQL. */
async function storedBooks(id: string, kind: 'top' | 'hate' | 'sub') {
  return sql<{ title: string; author: string | null }>(
    'select title, author from public.books where profile_id = $1 and kind = $2 order by position',
    [id, kind],
  )
}

test('Profil bearbeiten: the book search in every list, then a change offline reaches the database once she is back', async ({ page, context }) => {
  // Several searches and an offline round trip; the release runner's two cores take up to 40% longer.
  test.setTimeout(process.env.CI ? 120_000 : 60_000)
  const member = await signUpMember('Pia Piranesi')
  await completeMember(member, { bio: 'Früher.' })
  const asked = await stubBooks(page)
  const screens = await stubScreens(page)
  await signInWithSession(page, member)

  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.top').click()
  await expect(page.getByTestId('profileEdit.sheet.action')).toHaveText('Sichern')
  await page.setViewportSize(KEYBOARD_VIEW)
  // A tap on the second place opens the search palette over the page, the keyboard up.
  const second = page.getByTestId('profileEdit.sheet.top.title').nth(1)
  await second.click()
  const query = page.getByTestId('profileEdit.sheet.top.titleQuery')
  await expect(query).toBeFocused()
  await query.fill('')
  await query.pressSequentially('Pira', { delay: 40 })
  const option = page.getByTestId('profileEdit.sheet.top.titleSuggestion')
  await expect(option).toHaveCount(1)
  await expect(option).toHaveAttribute('aria-label', 'Piranesi, von Susanna Clarke, 2020')
  await option.click()
  await expect(page.getByTestId('profileEdit.sheet.top.titlePalette')).toHaveCount(0)
  // The place shows the book and its author; there is no author field to type in.
  await expect(second).toContainText('Piranesi')
  await expect(second.getByTestId('profileEdit.sheet.top.author')).toHaveText('Susanna Clarke')
  // Free text in the third place: the search offers nothing, Return takes it as typed.
  await page.getByTestId('profileEdit.sheet.top.title').nth(2).click()
  await query.fill('')
  await query.pressSequentially('Tagebuch 1998', { delay: 15 })
  await expect(page.getByTestId('profileEdit.sheet.top.titleNone')).toBeVisible()
  await query.press('Enter')
  await expect(page.getByTestId('profileEdit.sheet.top.title').nth(2)).toHaveText('Tagebuch 1998')
  await page.setViewportSize({ width: 393, height: 852 })
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/)
  await expect
    .poll(() => storedBooks(member.id, 'top'))
    .toEqual([
      { title: 'Middlemarch', author: 'George Eliot' },
      { title: 'Piranesi', author: 'Susanna Clarke' },
      { title: 'Tagebuch 1998', author: null },
    ])

  // SuB-Leichen: the same field.
  await page.getByTestId('profileEdit.sub').click()
  // An empty SuB is only „Buch hinzufügen“; it opens the first place and its search.
  await page.getByTestId('profileEdit.sheet.sub.add').click()
  const sub = page.getByTestId('profileEdit.sheet.sub.title').first()
  await page.getByTestId('profileEdit.sheet.sub.titleQuery').pressSequentially('I am Leg', { delay: 30 })
  await expect(page.getByTestId('profileEdit.sheet.sub.titleSuggestion')).toHaveCount(3)
  await page.getByTestId('profileEdit.sheet.sub.titleSuggestion').first().click()
  await expect(sub).toContainText('I Am Legend')
  await expect(sub.getByTestId('profileEdit.sheet.sub.author')).toHaveText('Richard Matheson')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/)
  await expect.poll(() => storedBooks(member.id, 'sub')).toEqual([{ title: 'I Am Legend', author: 'Richard Matheson' }])
  expect(asked.queries).toEqual(['Pira', 'Tagebuch 1998', 'I am Leg'])
  // The picked suggestions' covers went along to be kept with the books; the typed title has none.
  expect(asked.kept).toEqual([PIRANESI[0]!.cover, LEGEND[0]!.cover])

  // Mein Profil: her books in piles, each its own part. Her Lieblingsbücher have room for seven more (their
  // „+“ is there), so do her SuB-Leichen. Its „+“ opens the same search right here; the book picked is on that shelf at once and saved
  // like an edit. Back on Bearbeiten leads up to Mein Profil: since #128 a saved section stays there and
  // that screen carries no tab bar, so the tab is not the way there.
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.top')).toHaveCount(3)
  await expect(page.getByTestId('profile.addTop')).toBeVisible()
  await page.getByTestId('profile.addSub').click()
  const here = page.getByTestId('profile.addBookQuery')
  await expect(here).toBeFocused()
  await here.pressSequentially('Ich bin Leg', { delay: 30 })
  await expect(page.getByTestId('profile.addBookSuggestion')).toHaveCount(3)
  await page.getByTestId('profile.addBookSuggestion').nth(1).click()
  await expect(page.getByTestId('profile.addBookPalette')).toHaveCount(0)
  await expect(page.getByTestId('profile.subs').getByTestId('profile.sub')).toHaveCount(2)
  await expect(page.getByTestId('profile.sub').nth(1)).toContainText('Ich bin Legende')
  await expect.poll(() => storedBooks(member.id, 'sub')).toEqual([
    { title: 'I Am Legend', author: 'Richard Matheson' },
    { title: 'Ich bin Legende', author: 'Richard Matheson' },
  ])
  expect(asked.kept.at(-1)).toBe(LEGEND[1]!.cover)
  // Still her SuB's „+“: a third place is free.
  await expect(page.getByTestId('profile.addSub')).toBeVisible()

  // Lieblings-Serien & Filme: the same search with TMDB behind it, in Profil bearbeiten. Nothing is there yet
  // (the section is optional); two titles are a list (no minimum), a third joins later, and they show on
  // Mein Profil as the same row of covers.
  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.screens').click()
  await pickScreen(page, 'profileEdit.sheet.screen.title', 'Fleab')
  await pickScreen(page, 'profileEdit.sheet.screen.title', 'Dune')
  await expect(page.getByTestId('profileEdit.sheet.screen.need')).toHaveCount(0)
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await expect
    .poll(() => sql<{ title: string }>('select title from public.screens where profile_id = $1 order by position', [member.id]))
    .toEqual([{ title: 'Fleabag' }, { title: 'Dune' }])
  await page.getByTestId('profileEdit.screens').click()
  await pickScreen(page, 'profileEdit.sheet.screen.title', 'Arca')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await expect
    .poll(() => sql<{ title: string; kind: string | null; tmdb_id: number | null }>('select title, kind, tmdb_id from public.screens where profile_id = $1 order by position', [member.id]))
    .toEqual([
      { title: 'Fleabag', kind: 'tv', tmdb_id: FLEABAG.tmdb_id },
      { title: 'Dune', kind: 'movie', tmdb_id: DUNE.tmdb_id },
      { title: 'Arcane', kind: 'tv', tmdb_id: 94605 },
    ])
  expect(screens.queries).toEqual(['Fleab', 'Dune', 'Arca'])
  expect(screens.kept).toEqual([FLEABAG.poster, DUNE.poster, '/arcane0stub.jpg'])
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.screen')).toContainText(['Fleabag', 'Dune', 'Arcane'])

  // Offline: Speichern returns at once and says it will save once she is online. The screen is
  // opened the app's own way first (the dev server hands out a screen's code when it is first
  // opened; the installed app has it all precached), then the connection goes.
  await page.getByTestId('profile.edit').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await page.getByTestId('profileEdit.bio').click()
  await expect(page.getByTestId('wizardBio.text')).toHaveValue('Früher.')
  await context.setOffline(true)
  await page.getByTestId('wizardBio.text').fill('Im Zug geschrieben.')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden({ timeout: 1_500 })
  await expect(page.getByTestId('profileEdit.bio')).toContainText('Im Zug geschrieben.', { timeout: 1_500 })
  await expect(page.getByTestId('profileEdit.saving')).toHaveText(OFFLINE_LINE, { timeout: 10_000 })
  // The quiet line stands on Mein Profil too, so back leads up to it.
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.about')).toContainText('Im Zug geschrieben.')
  await expect(page.getByTestId('profile.saving')).toHaveText(OFFLINE_LINE, { timeout: 10_000 })
  expect((await profileOf(member.email)).bio).toBe('Früher.')

  // Back online (and a reload in between): the edit was kept on the device and goes out.
  await context.setOffline(false)
  await page.goto('/profil')
  await expect(page.getByTestId('profile.about')).toContainText('Im Zug geschrieben.')
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 20_000 }).toBe('Im Zug geschrieben.')
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
})
