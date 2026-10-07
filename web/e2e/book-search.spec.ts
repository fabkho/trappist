import { expect, test, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { landscapePng } from './support/wizard'

/**
 * The book search in every book list (docs/parity.md, "Buchsuche"): typing a
 * title opens suggestions (cover, title, author, year) under the field; picking
 * one fills title and author; anything else stays as typed. The function
 * `books` is stubbed in the browser (its real sources never answer a test: the
 * function itself is tested against a stub in web/tests/books.test.ts); the
 * rest — Profil bearbeiten, storing — is the real thing. One journey; the wizard's
 * Top 3 uses the same field (and the wizard walk covers the step).
 */

/** An iPhone 15 with the keyboard up: 393 wide, about 480 of the page left to see. */
const KEYBOARD_VIEW = { width: 393, height: 480 }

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

/** Her books of a kind with their authors, over SQL. */
async function storedBooks(id: string, kind: 'top' | 'hate' | 'sub') {
  return sql<{ title: string; author: string | null }>(
    'select title, author from public.books where profile_id = $1 and kind = $2 order by position',
    [id, kind],
  )
}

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
