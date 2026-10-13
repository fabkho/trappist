import { expect, test } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { createProfile } from '../app/data/profile'
import { signInWithSession } from './support/session'

/**
 * A tap on a book on another member's profile (Lieblingsbücher, „Hat mir nicht gefallen“) opens a sheet with
 * the cover, title, author, the Klappentext when it is known and one button into the viewer's own book app
 * (Goodreads → READO → Fable → Bookie, from her own profile links; none: Open Library). The order and the URLs
 * are a pure rule (tests/book-links.test.ts); here is the journey across the member sheet, the stored
 * ISBN/Klappentext and the viewer's links. Members of the flow's own.
 */

test('a book on a member sheet opens the sheet; its button leads into the viewer\'s own app', async ({ page }) => {
  const owner = await signUpMember('Berta Bücherin')
  const viewer = await signUpMember('Vera Leserin')
  await completeMember(owner, { hate: [{ title: 'Ulysses', author: 'James Joyce' }] })
  await completeMember(viewer)
  // Berta's first favourite was picked from the search: it carries its ISBN and Klappentext; the others are older books.
  const set = await createProfile(owner.client).setBooks('top', [
    { title: 'Piranesi', author: 'Susanna Clarke', isbn: '9781635575637', blurb: 'Ein Haus mit tausend Sälen.\n\nUnd ein Mann, der es kartiert.' },
    { title: 'Stoner', author: 'John Williams' },
    { title: 'Die Wand', author: 'Marlen Haushofer' },
  ])
  expect(set.error).toBeNull()
  // Vera's links: READO only to begin with.
  const veraProfile = createProfile(viewer.client)
  const blank = { instagram: null, goodreads: null, reado: 'vera_liest', tiktok: null, fable: null, bookie: null }
  expect((await veraProfile.setHandles(blank)).error).toBeNull()

  await signInWithSession(page, viewer)
  const open = async (testid: string, index = 0) => {
    await page.goto(`/karte?mitglied=${owner.id}`)
    await expect(page.getByTestId('member.name')).toHaveText('Berta Bücherin')
    const book = page.getByTestId(testid).nth(index)
    await book.scrollIntoViewIfNeeded()
    await book.click()
    await expect(page.getByTestId('book.sheet')).toBeVisible()
  }

  // READO is the first app she has: the sheet shows the book and leads to READO (no book URL there: its home).
  await open('profile.top')
  await expect(page.getByTestId('book.title')).toHaveText('Piranesi')
  await expect(page.getByTestId('book.author')).toHaveText('von Susanna Clarke')
  await expect(page.getByTestId('book.blurb')).toContainText('Ein Haus mit tausend Sälen.')
  const button = page.getByTestId('book.open')
  await expect(button).toHaveText('In READO öffnen')
  await expect(button).toHaveAttribute('href', 'https://reado.app/de')
  await expect(button).toHaveAttribute('target', '_blank')
  await expect(button).toHaveAttribute('rel', /noopener/)

  // With a Goodreads link, Goodreads wins, and the book's ISBN is in the address.
  await veraProfile.setHandles({ ...blank, goodreads: 'https://www.goodreads.com/user/show/12345-vera' })
  await open('profile.top')
  await expect(button).toHaveText('In Goodreads öffnen')
  await expect(button).toHaveAttribute('href', 'https://www.goodreads.com/book/isbn/9781635575637')
  await page.getByTestId('book.sheet.action').click()
  await expect(page.getByTestId('book.sheet')).toBeHidden()
  await expect(page.getByTestId('member.sheet')).toBeVisible()

  // A book from before (no ISBN, no Klappentext) shows what exists and searches instead; „Nicht meins“ opens too.
  await page.getByTestId('profile.top').nth(1).click()
  await expect(page.getByTestId('book.title')).toHaveText('Stoner')
  await expect(page.getByTestId('book.blurb')).toHaveCount(0)
  await expect(button).toHaveAttribute('href', 'https://www.goodreads.com/search?q=Stoner%20John%20Williams')
  await page.getByTestId('book.sheet.action').click()
  await expect(page.getByTestId('book.sheet')).toBeHidden()
  const hate = page.getByTestId('profile.hateBook').first()
  // Below the fold of the sheet at its medium height: the tap is sent to the book itself.
  await hate.dispatchEvent('click')
  await expect(page.getByTestId('book.title')).toHaveText('Ulysses')
})
