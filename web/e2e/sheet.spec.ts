import { expect, test, type Locator, type Page } from '@playwright/test'
import { mailCount, readMailedCode, sleep, sql } from '../tests/support/stack'

/**
 * The member sheet under a finger in its content (#182, #222): the sheet follows the finger move
 * by move (no easing after it, the action footer stands still) while the content scrolls to its
 * top first, then the finger takes the sheet between medium, large and closed.
 *
 * The only sheet flow left after the e2e diet (docs/plans/ci-cost.md): what a sheet shows of a
 * member, the query `?mitglied=`, the connect request and Annehmen are steps of `map.spec.ts` and
 * `inbox.spec.ts`, the detent maths and the places are `tests/sheet-drag.test.ts` and
 * `tests/motion.test.ts`, and the refusals are rules (`tests/connection-rules.test.ts`). This
 * property — the sheet's edge under the finger during a real gesture — has no cheaper guard: it is
 * a rendering and browser behavior, and the last time it broke (#222) the sheet trailed the finger
 * by up to 258 px in WebKit, which no unit test sees.
 */

const DEV = 'dev@trappist.local'

/** A seeded member's id, read over SQL: ids are random per reset. */
async function idOf(email: string): Promise<string> {
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  if (!row) throw new Error(`No account for ${email}`)
  return row.id
}

/** Signs `email` in through the form, reading the code of the mail that this sign-in sends. */
async function signInAs(page: Page, email: string) {
  // The dev server's Nuxt DevTools bar sits over the bottom of the screen, where the action area is.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '#nuxt-devtools-container { display: none !important; }'
      document.head.append(style)
    })
  })
  const before = await mailCount(email)
  await page.goto('/')
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  // The latest mail is the previous sign-in's until the new one lands.
  for (let i = 0; i < 50 && (await mailCount(email)) === before; i++) await sleep(200)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))
  await expect(page).not.toHaveURL(/\/(verify|sign-in|sign-up)$/)
  // Tab shell and her own profile are there: the sheet can be told from her own id.
  await expect(page.getByTestId('tabs.bar')).toBeVisible()
}

/** Opens the sheet of `id` the way the map does and waits for the member to be shown. */
async function openSheet(page: Page, id: string, name?: string) {
  await page.goto(`/karte?mitglied=${id}`)
  await expect(page.getByTestId('member.sheet')).toBeVisible()
  if (name) await expect(page.getByTestId('member.name')).toHaveText(name)
  await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', /^(none|requested|incoming|connected)$/)
  // Let the settle finish: a drag needs the sheet to stand still (opening slide, measure of medium).
  await standsStill(page.getByTestId('member.sheet'))
}

/**
 * Waits until a sheet stands still: no animation of its own is running and its top edge has stayed
 * put for a quarter of a second. Stability alone is not enough: release 1.15.0's runner
 * (two cores, the dev server compiling alongside) read the text sheet's "rest" at 107 px and at 45 px
 * on its two tries where it stands at -4, i.e. mid-slide yet "still" for 250 ms (a stalled frame; not
 * reproduced on a laptop, even under load). An animation counts as running until the page has had the
 * frame that finishes it. (#182 took the fixed 600 ms wait away without a stand-in: on the
 * runner the first drag then started in the slide and the sheet was let go of closed, "member.sheet" gone.)
 */
async function standsStill(sheet: Locator) {
  await expect
    .poll(
      () =>
        sheet.evaluate(
          (el) =>
            new Promise<boolean>((resolve) => {
              const before = el.getBoundingClientRect().top
              setTimeout(() => resolve(el.getAnimations().length === 0 && before === el.getBoundingClientRect().top), 250)
            }),
        ),
      { timeout: 10_000 },
    )
    .toBe(true)
}

/**
 * The height between the two detents as the sheet stands them now: medium is measured
 * from its parts (the grabber, the head, the action footer), large is a share of the
 * screen, so it moves with the viewport, the fonts and the height of her head. Read from
 * the sheet's own tokens (`--detent-medium`, `--detent-large`): no number to keep in
 * step by hand, and a drag of exactly this lands on the other detent.
 */
async function detentSpan(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="member.sheet"]') as HTMLElement
    const style = getComputedStyle(sheet)
    const height = window.innerHeight
    const medium = height - Number.parseFloat(style.getPropertyValue('--detent-medium'))
    const large = height - Number.parseFloat(style.getPropertyValue('--detent-large')) * height
    return Math.round(medium - large)
  })
}

/**
 * A finger on the sheet's content: touch events dispatched by hand (WebKit's desktop build has no
 * `Touch` constructor, and Playwright's touchscreen only taps), starting on whatever stands at
 * (`x`, `y`) and moving `dy` px (negative = up) in `steps` moves, `pause` ms apart. No browser pans
 * for these, so the page stands in for it: a move that nobody `preventDefault`ed scrolls the
 * scroller's content (`member.scroll`) by the finger's distance, which is what the browser would have done.
 * Returns the moves the sheet took for itself (`defaultPrevented`), how far the content
 * scrolled, and, for the member sheet, `follow`: before every move (a pause after the last one,
 * as a frame would show it) how far the finger, the sheet's top edge and the action footer's top
 * edge have come from where they started (px, up is negative).
 */
async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  dy: number,
  { steps = 16, pause = 16, scroller: selector = '[data-testid="member.scroll"]' } = {},
) {
  return page.evaluate(
    async ({ x, y, dy, steps, pause, selector }) => {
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
      const sheet = document.querySelector('[data-testid="member.sheet"]')
      const footer = document.querySelector('[data-testid="member.actions"]')
      const topOf = (el: Element | null) => el?.getBoundingClientRect().top ?? 0
      const sheet0 = topOf(sheet)
      const footer0 = topOf(footer)
      const follow: { finger: number; sheet: number; footer: number }[] = []
      const look = () => follow.push({ finger: last - y, sheet: topOf(sheet) - sheet0, footer: topOf(footer) - footer0 })
      let taken = 0
      let last = y
      fire('touchstart', y)
      for (let i = 1; i <= steps; i++) {
        await new Promise((resolve) => setTimeout(resolve, pause))
        look()
        const py = y + (dy * i) / steps
        if (fire('touchmove', py)) taken++
        else scroller.scrollTop -= py - last
        last = py
      }
      await new Promise((resolve) => setTimeout(resolve, pause))
      look()
      fire('touchend', y + dy)
      return { taken, scrolled: scroller.scrollTop - before, follow }
    },
    { ...from, dy, steps, pause, selector },
  )
}

const sheetTop = (page: Page) => page.evaluate(() => document.querySelector('[data-testid="member.sheet"]')!.getBoundingClientRect().top)

test('a finger in the content scrolls it until its top, then takes the sheet: down to medium and away, up again to grow it first', async ({ page }) => {
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')
  await openSheet(page, clara, 'Clara Weber')
  const sheet = page.getByTestId('member.sheet')
  const scroll = page.getByTestId('member.scroll')
  const span = await detentSpan(page)
  const at = async () => {
    const box = (await scroll.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + 140 }
  }

  // At medium the content is no scroller: a finger up on it grows the sheet, to large, and no further.
  const grew = await touchDrag(page, await at(), -(span + 60))
  expect(grew.taken).toBeGreaterThan(0)
  // On its way there the sheet is under the finger at every step, not easing after it, and the
  // action footer stands still at the bottom of the screen (r10: the sheet's transition ran on).
  const onTheWay = grew.follow.filter((step) => step.finger > -span)
  expect(onTheWay.length).toBeGreaterThan(8)
  for (const step of onTheWay) {
    expect(Math.abs(step.sheet - step.finger)).toBeLessThanOrEqual(1)
    expect(Math.abs(step.footer)).toBeLessThanOrEqual(1)
  }
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)
  await expect.poll(() => scroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

  // At large, content scrolled down: a finger down scrolls it back and the sheet stays where it is.
  await scroll.evaluate((el) => (el.scrollTop = 400))
  const top = await sheetTop(page)
  const scrolledBack = await touchDrag(page, await at(), 150)
  expect(scrolledBack.taken).toBe(0)
  expect(scrolledBack.scrolled).toBeLessThan(-100)
  expect(await sheetTop(page)).toBeCloseTo(top, 0)
  await expect(sheet).toHaveAttribute('data-detent', 'large')

  // One gesture from there: down past the top of the content, the sheet follows the rest of the way
  // (the content has 250 px left to scroll; the finger goes 250 + span + 40 and lets go slowly).
  const left = await scroll.evaluate((el) => el.scrollTop)
  expect(left).toBeGreaterThan(0)
  const handOff = await touchDrag(page, await at(), left + span + 40, { steps: 30, pause: 30 })
  expect(handOff.taken).toBeGreaterThan(0)
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  expect(await scroll.evaluate((el) => el.scrollTop)).toBe(0)
  await sleep(700)

  // Up again from medium: the sheet grows first, and what is left of the finger's way scrolls.
  await touchDrag(page, await at(), -(span + 60))
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(20)

  // Back at the top of the content, a long finger down lets the sheet go.
  await scroll.evaluate((el) => (el.scrollTop = 0))
  await touchDrag(page, await at(), 250, { steps: 5, pause: 8 })
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(sheet).toHaveCount(0)
})
