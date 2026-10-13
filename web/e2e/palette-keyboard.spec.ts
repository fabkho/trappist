import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { fakeKeyboard, showKeyboard } from './support/keyboard'
import { signInWithSession } from './support/session'

/**
 * The search palette on the iOS keyboard (r10, docs/parity.md "Buchsuche"): it stands right above the keyboard's
 * edge, also when iOS has panned the visual viewport to the query (the owner's iPhone: the palette floated the pan
 * too high, its top off the screen, its list out of reach), and its list scrolls. The keyboard is a stand-in
 * (support/keyboard.ts): an iPhone 15's 852 with 486 left in view, as on the owner's screenshot, panned by 155.
 */

const VISIBLE = 486
const PAN = 155
/** `--spacing-sm`: the palette's gap above the keyboard. */
const GAP = 8

const SEVEN = Array.from({ length: 8 }, (_, n) => ({
  title: n ? `The Seven, Teil ${n}` : 'The Seven',
  author: 'Peter Newman',
  year: 2017 + n,
  cover: null,
}))

/** The installed app: the whole screen is the page (Safari's toolbars would take 193 of it). */
test.use({ viewport: { width: 393, height: 852 } })

async function stubBooks(page: Page) {
  await page.route('**/functions/v1/books**', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
    const q = String(request.postDataJSON()?.q ?? '')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: /seven/i.test(q) ? SEVEN : [] }) })
  })
}

async function box(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect()
    return { top: Math.round(top), bottom: Math.round(bottom) }
  })
}

test('the book search palette stands right on the keyboard, also when iOS panned to it, and its list scrolls', async ({ page }) => {
  const member = await signUpMember('Klara Keyboard')
  await completeMember(member)
  await stubBooks(page)
  await fakeKeyboard(page)
  await signInWithSession(page, member)

  await page.goto('/profil')
  await page.getByTestId('profile.addSub').click()
  const palette = page.getByTestId('profile.addBookPalette')
  const query = page.getByTestId('profile.addBookQuery')
  await expect(query).toBeFocused()
  // Not a contact field: nothing for iOS to offer „Kontakt autom. ausfüllen“ for.
  await expect(query).toHaveAttribute('autocomplete', 'off')
  await expect(query).toHaveAttribute('name', /search/)
  await expect(query).toHaveAttribute('enterkeyhint', 'search')

  // The keyboard comes up: the palette's bottom `sm` above its edge.
  await showKeyboard(page, VISIBLE)
  await expect.poll(async () => (await box(palette)).bottom).toBe(VISIBLE - GAP)

  await query.pressSequentially('The seven', { delay: 20 })
  await expect(page.getByTestId('profile.addBookSuggestion')).toHaveCount(SEVEN.length)
  await expect.poll(async () => (await box(palette)).bottom).toBe(VISIBLE - GAP)

  // iOS pans the visual viewport to the query (the window cannot scroll under the palette): what she sees starts
  // PAN down the layout viewport, and the palette follows the keyboard's edge there instead of floating above it.
  await showKeyboard(page, VISIBLE, PAN)
  await expect.poll(async () => (await box(palette)).bottom).toBe(PAN + VISIBLE - GAP)
  // Its top is on the screen (below the pan's top), so nothing of it is out of reach.
  expect((await box(palette)).top).toBeGreaterThanOrEqual(PAN)

  // The list scrolls itself (the palette never does), on a finger's vertical pan only, and keeps it.
  const list = page.getByTestId('profile.addBookSuggestions')
  const style = await list.evaluate((element) => {
    const css = getComputedStyle(element)
    return { overflowY: css.overflowY, overscroll: css.overscrollBehaviorY, touchAction: css.touchAction, overflows: element.scrollHeight > element.clientHeight }
  })
  expect(style).toEqual({ overflowY: 'auto', overscroll: 'contain', touchAction: 'pan-y', overflows: true })
  // The farthest answer (at the top: the nearest is next to the query) is out of view, then scrolled to.
  const farthest = page.getByTestId('profile.addBookSuggestion').last()
  const listBox = await box(list)
  expect((await box(farthest)).top).toBeLessThan(listBox.top)
  await list.evaluate((element) => element.scrollBy({ top: -element.scrollHeight, behavior: 'instant' }))
  await expect.poll(async () => (await box(farthest)).top).toBeGreaterThanOrEqual(listBox.top)
  expect((await box(farthest)).top).toBeGreaterThanOrEqual(PAN)
  await farthest.click()
  await expect(palette).toHaveCount(0)
  await expect(page.getByTestId('profile.subs')).toContainText('The Seven, Teil 7')
})
