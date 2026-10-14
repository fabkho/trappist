import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { fakeKeyboard, hideKeyboard, showKeyboard } from './support/keyboard'
import { signInWithSession } from './support/session'

/**
 * The search palette on the iOS keyboard (r10, docs/parity.md "Buchsuche"), one member, one journey of three
 * looks at what iOS does to it. The keyboard is a stand-in (support/keyboard.ts): an iPhone 15's 852 with 486 left
 * in view, as on the owner's screenshot, panned by 155.
 *
 * 1. On Mein Profil the palette stands right above the keyboard's edge, also when iOS has panned the visual
 *    viewport to the query (the owner's iPhone: the palette floated the pan too high, its top off the screen, its
 *    list out of reach), and its list scrolls.
 * 2. The tab bar is back on the screen's bottom after a keyboard iOS left panned.
 * 3. Over the Lieblingsbücher sheet the palette's answers scroll under a finger, while the sheet stands still. The
 *    cause, measured in the iOS Simulator with real touches: the palette faded in from `opacity: 0`, and its query
 *    took the keyboard while it was still transparent; a field that takes the keyboard in a transparent layer
 *    leaves that layer's scrolling list dead under the finger on iOS (UiSearchPalette focuses first and fades in
 *    after, as Libellus does). WebKit in Playwright pans for no touch, so the flow checks what it can: that the
 *    query takes the focus with nothing of the palette transparent, that no listener takes a finger's move on the
 *    list for itself, and that the list scrolls under it while the sheet and the page stand still. The touches are
 *    dispatched by hand.
 *
 * Layout and keyboard physics, so the by-hand check on a phone stays (docs/parity.md): this is the one flow that
 * looks at them, in WebKit, and it merges what were three.
 */

const VISIBLE = 486
const PAN = 155
/** `--spacing-sm`: the palette's gap above the keyboard. */
const GAP = 8

/** As many as the search shows (data/bookSearch.ts). */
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
    const body = request.postDataJSON() ?? {}
    if (body.store) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cover: null }) })
    const q = String(body.q ?? '')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: /seven/i.test(q) ? SEVEN : [] }) })
  })
}


async function box(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect()
    return { top: Math.round(top), bottom: Math.round(bottom) }
  })
}

/** Records, for every search query that takes the focus, how much of it shows: its opacity times all of its ancestors'. */
async function watchFocusOpacity(page: Page) {
  await page.addInitScript(() => {
    const seen: number[] = []
    Object.defineProperty(window, '__focusOpacity', { value: seen })
    document.addEventListener(
      'focusin',
      (event) => {
        const field = event.target
        if (!(field instanceof HTMLInputElement) || field.getAttribute('role') !== 'combobox') return
        let shown = 1
        for (let el: Element | null = field; el; el = el.parentElement) shown *= Number(getComputedStyle(el).opacity)
        seen.push(shown)
      },
      true,
    )
  })
}

/** A finger on (`x`, `y`) moving `dy` px; the page scrolls `scroller` for the moves nobody took. */
async function touchDrag(page: Page, from: { x: number; y: number }, dy: number, selector: string, steps = 16) {
  return page.evaluate(
    async ({ x, y, dy, steps, selector }) => {
      const target = document.elementFromPoint(x, y)!
      const scroller = document.querySelector<HTMLElement>(selector)!
      const before = scroller.scrollTop
      const fire = (type: string, py: number) => {
        const point = [{ identifier: 1, clientX: x, clientY: py, target }]
        const event = new Event(type, { bubbles: true, cancelable: true })
        const touches = type === 'touchend' ? [] : point
        Object.defineProperties(event, { touches: { value: touches }, targetTouches: { value: touches }, changedTouches: { value: point } })
        target.dispatchEvent(event)
        return event.defaultPrevented
      }
      let taken = 0
      let last = y
      fire('touchstart', y)
      for (let i = 1; i <= steps; i++) {
        await new Promise((resolve) => setTimeout(resolve, 16))
        const py = y + (dy * i) / steps
        if (fire('touchmove', py)) taken++
        else scroller.scrollTop -= py - last
        last = py
      }
      fire('touchend', y + dy)
      return { taken, scrolled: scroller.scrollTop - before, inList: Boolean(target.closest(selector)) }
    },
    { ...from, dy, steps, selector },
  )
}

const top = (page: Page, testid: string) =>
  page.evaluate((id) => Math.round(document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top), testid)

test('the book search palette on the iOS keyboard: stands on it, also panned, its list scrolls, the tab bar comes back, and over a sheet the list scrolls under a finger', async ({ page }) => {
  const member = await signUpMember('Klara Keyboard')
  await completeMember(member)
  await stubBooks(page)
  await fakeKeyboard(page)
  await watchFocusOpacity(page)
  await signInWithSession(page, member)

  // ---- 1. on the keyboard, panned, scrolling
  await page.goto('/profil')
  const bar = page.getByTestId('tabs.bar')
  const floatBottom = await bar.evaluate((element) => Number.parseFloat(getComputedStyle(element).bottom))
  const rest = 852 - floatBottom
  await expect.poll(async () => (await box(bar)).bottom).toBe(rest)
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
  await hideKeyboard(page)

  // ---- 2. the tab bar after a pan
  // A layer on the keyboard (the palette, pinned), iOS pans to its field; the layer closes, the keyboard goes,
  // and the pan stays (iOS 26). Everything fixed now stands PAN up the screen — unless put right.
  await page.getByTestId('profile.addSub').click()
  await showKeyboard(page, VISIBLE, 330)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('profile.addBookPalette')).toHaveCount(0)
  await hideKeyboard(page, 330)
  // On the screen (layout − pan) the bar's bottom is where it rests.
  await expect.poll(async () => (await box(bar)).bottom - 330).toBe(rest)
  // A scroll nudge was tried first; the stand-in keeps its pan, so the bar is moved by it.
  await expect(page.locator('html')).toHaveAttribute('style', /--viewport-pan: 330px/)

  // iOS lets go of the pan: the bar is where it always was.
  await hideKeyboard(page, 0)
  await expect.poll(async () => (await box(bar)).bottom).toBe(rest)
  await expect(page.locator('html')).not.toHaveAttribute('style', /--viewport-pan/)

  // ---- 3. over the Lieblingsbücher sheet
  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.top').click()
  const sheet = page.getByTestId('profileEdit.sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet).not.toHaveAttribute('data-moving')

  // „Buch hinzufügen“: the palette opens over the sheet and its query takes the keyboard at once — with all of the
  // palette there to see (not halfway into its fade, which is what left the list dead on iOS).
  await page.getByTestId('profileEdit.sheet.top.add').click()
  const sheetPalette = page.getByTestId('profileEdit.sheet.top.titlePalette')
  const sheetQuery = page.getByTestId('profileEdit.sheet.top.titleQuery')
  await expect(sheetQuery).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { __focusOpacity: number[] }).__focusOpacity)).toEqual([1])
  await showKeyboard(page, VISIBLE)

  await sheetQuery.pressSequentially('The seven', { delay: 20 })
  await expect(page.getByTestId('profileEdit.sheet.top.titleSuggestion')).toHaveCount(SEVEN.length)
  // The palette has finished rising: no animation of it is running any more.
  await expect.poll(() => sheetPalette.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0)

  const sheetList = page.getByTestId('profileEdit.sheet.top.titleSuggestions')
  expect(await sheetList.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  const sheetTop = await top(page, 'profileEdit.sheet')
  const paletteTop = await top(page, 'profileEdit.sheet.top.titlePalette')
  const scrollY = await page.evaluate(() => window.scrollY)

  // A finger down the list (towards the farther answers, above): nobody takes a move for himself, the list scrolls,
  // the palette, the sheet behind it and the page stay where they are.
  const sheetListBox = (await sheetList.boundingBox())!
  const down = await touchDrag(page, { x: sheetListBox.x + sheetListBox.width / 2, y: sheetListBox.y + sheetListBox.height * 0.3 }, 80, '[data-testid="profileEdit.sheet.top.titleSuggestions"]')
  expect(down).toMatchObject({ taken: 0, inList: true })
  expect(down.scrolled).toBeLessThan(-40)
  expect(await top(page, 'profileEdit.sheet')).toBe(sheetTop)
  expect(await top(page, 'profileEdit.sheet.top.titlePalette')).toBe(paletteTop)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  await expect(sheet).not.toHaveAttribute('data-moving')

  // And back up, the same.
  const up = await touchDrag(page, { x: sheetListBox.x + sheetListBox.width / 2, y: sheetListBox.y + sheetListBox.height * 0.7 }, -50, '[data-testid="profileEdit.sheet.top.titleSuggestions"]')
  expect(up).toMatchObject({ taken: 0, inList: true })
  expect(up.scrolled).toBeGreaterThan(25)
  expect(await top(page, 'profileEdit.sheet')).toBe(sheetTop)
  expect(await top(page, 'profileEdit.sheet.top.titlePalette')).toBe(paletteTop)

  // The farthest answer is reached and taken: it is the new place in the sheet.
  const sheetFarthest = page.getByTestId('profileEdit.sheet.top.titleSuggestion').last()
  await sheetList.evaluate((element) => element.scrollBy({ top: -element.scrollHeight, behavior: 'instant' }))
  await sheetFarthest.click()
  await expect(sheetPalette).toHaveCount(0)
  await expect(page.getByTestId('profileEdit.sheet.top.title').last()).toContainText('The Seven, Teil 7')
})
