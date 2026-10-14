import { expect, test, type Page, type Route } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { fakeKeyboard, showKeyboard } from './support/keyboard'
import { signInWithSession } from './support/session'

/**
 * The search palette's answers scroll under a finger, also when the palette stands over a sheet (r10, the owner's
 * iPhone: in Profil bearbeiten → Lieblingsbücher → „Buch hinzufügen“ the list did not scroll, the drag moved the page
 * and the sheet behind it instead).
 *
 * The cause, measured in the iOS Simulator with real touches (docs/parity.md, "Buchsuche"): the palette faded in from
 * `opacity: 0` (a Vue `<Transition>`), and its query took the keyboard while it was still transparent. A field that
 * takes the keyboard in a layer that is transparent at that moment leaves that layer's scrolling list dead under the
 * finger on iOS; the pan goes to the document. UiSearchPalette focuses first and fades in after, as Libellus does.
 *
 * WebKit in Playwright pans for no touch (its desktop build has no touch scrolling), so the flow checks what it can:
 * that the query takes the focus with nothing of the palette transparent, that no listener (the palette's own drag,
 * the sheet's) takes a finger's move on the list for itself, and that the list scrolls under it while the sheet and
 * the page stand still. The touches are dispatched by hand, as in sheet.spec.ts.
 */

const VISIBLE = 486

/** As many as the search shows (data/bookSearch.ts). */
const SEVEN = Array.from({ length: 8 }, (_, n) => ({
  title: n ? `The Seven, Teil ${n}` : 'The Seven',
  author: 'Peter Newman',
  year: 2017 + n,
  cover: null,
}))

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

/** A finger on (`x`, `y`) moving `dy` px; the page scrolls `scroller` for the moves nobody took (sheet.spec.ts, touchDrag). */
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

test('in the Lieblingsbücher sheet the search palette takes the keyboard fully shown, and its answers scroll under a finger while the sheet stands still', async ({ page }) => {
  const member = await signUpMember('Lotte Liste')
  await completeMember(member)
  await stubBooks(page)
  await fakeKeyboard(page)
  await watchFocusOpacity(page)
  await signInWithSession(page, member)

  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.top').click()
  const sheet = page.getByTestId('profileEdit.sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet).not.toHaveAttribute('data-moving')

  // „Buch hinzufügen“: the palette opens over the sheet and its query takes the keyboard at once — with all of the
  // palette there to see (not halfway into its fade, which is what left the list dead on iOS).
  await page.getByTestId('profileEdit.sheet.top.add').click()
  const palette = page.getByTestId('profileEdit.sheet.top.titlePalette')
  const query = page.getByTestId('profileEdit.sheet.top.titleQuery')
  await expect(query).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { __focusOpacity: number[] }).__focusOpacity)).toEqual([1])
  await showKeyboard(page, VISIBLE)

  await query.pressSequentially('The seven', { delay: 20 })
  await expect(page.getByTestId('profileEdit.sheet.top.titleSuggestion')).toHaveCount(SEVEN.length)
  // The palette has finished rising: no animation of it is running any more.
  await expect.poll(() => palette.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0)

  const list = page.getByTestId('profileEdit.sheet.top.titleSuggestions')
  expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  const sheetTop = await top(page, 'profileEdit.sheet')
  const paletteTop = await top(page, 'profileEdit.sheet.top.titlePalette')
  const scrollY = await page.evaluate(() => window.scrollY)

  // A finger down the list (towards the farther answers, above): nobody takes a move for himself, the list scrolls,
  // the palette, the sheet behind it and the page stay where they are.
  const box = (await list.boundingBox())!
  const down = await touchDrag(page, { x: box.x + box.width / 2, y: box.y + box.height * 0.3 }, 80, '[data-testid="profileEdit.sheet.top.titleSuggestions"]')
  expect(down).toMatchObject({ taken: 0, inList: true })
  expect(down.scrolled).toBeLessThan(-40)
  expect(await top(page, 'profileEdit.sheet')).toBe(sheetTop)
  expect(await top(page, 'profileEdit.sheet.top.titlePalette')).toBe(paletteTop)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  await expect(sheet).not.toHaveAttribute('data-moving')

  // And back up, the same.
  const up = await touchDrag(page, { x: box.x + box.width / 2, y: box.y + box.height * 0.7 }, -50, '[data-testid="profileEdit.sheet.top.titleSuggestions"]')
  expect(up).toMatchObject({ taken: 0, inList: true })
  expect(up.scrolled).toBeGreaterThan(25)
  expect(await top(page, 'profileEdit.sheet')).toBe(sheetTop)
  expect(await top(page, 'profileEdit.sheet.top.titlePalette')).toBe(paletteTop)

  // The farthest answer is reached and taken: it is the new place in the sheet.
  const farthest = page.getByTestId('profileEdit.sheet.top.titleSuggestion').last()
  await list.evaluate((element) => element.scrollBy({ top: -element.scrollHeight, behavior: 'instant' }))
  await farthest.click()
  await expect(palette).toHaveCount(0)
  await expect(page.getByTestId('profileEdit.sheet.top.title').last()).toContainText('The Seven, Teil 7')
})
