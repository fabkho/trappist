import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

/**
 * The member sheet's dim and its scrolling, 390 × 844 in Papier and Blau (owner's round r10):
 * a script, not a flow (run: playwright test -c playwright.guide.config.ts sheet-scroll-shots).
 *
 * Shot 3 is the one the owner reported: at large with the content at its top, a finger pulls the
 * sheet down 60 px and it springs back. The dim over the map must stand at every detent, and until
 * r10 it was left to Vaul's stylesheet, which hides the overlay as soon as the sheet stands above
 * `fadeFromIndex` — the large detent — so the pull's inline opacity was the dim's only owner and the
 * sheet took it away instead of writing it (`scrimAt`, components/member/detents.ts).
 */
const OUT = process.env.SHEET_SCROLL_SHOTS || '/tmp/sheet-scroll-shots'
mkdirSync(OUT, { recursive: true })

test.use({
  ...devices['iPhone 13'],
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
})

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

/** A member's id, read over SQL: the seed's ids are fixed but the lookup keeps it honest. */
async function idOf(email: string): Promise<string> {
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  if (!row) throw new Error(`No account for ${email}`)
  return row.id
}

/**
 * A finger on the sheet's content, the phone's own touch events (WebKit's desktop build has no
 * `Touch` constructor and Playwright's touchscreen only taps, e2e/sheet.spec.ts does the same).
 * Nobody pans for these, so the page stands in for the browser: a move nobody `preventDefault`ed
 * scrolls the scroller by the finger's distance. Returns whether the sheet took the moves.
 */
async function touchDrag(page: Page, from: { x: number; y: number }, dy: number, steps = 14) {
  return page.evaluate(
    async ({ x, y, dy, steps }) => {
      const target = document.elementFromPoint(x, y)!
      const scroller = document.querySelector<HTMLElement>('[data-testid="member.scroll"]')!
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
        const py = y + (dy * i) / steps
        if (fire('touchmove', py)) taken++
        else scroller.scrollTop -= py - last
        last = py
        await new Promise((resolve) => setTimeout(resolve, 16))
      }
      fire('touchend', y + dy)
      return { taken, scrollTop: Math.round(scroller.scrollTop) }
    },
    { ...from, dy, steps },
  )
}

/** The dim over the map, as the page computes it: 1 with the sheet at either detent. */
const dim = (page: Page) =>
  page.evaluate(() => {
    const overlay = document.querySelector('.member-overlay') as HTMLElement
    return {
      opacity: getComputedStyle(overlay).opacity,
      inline: overlay.style.opacity || '(none)',
      detent: (document.querySelector('[data-testid="member.sheet"]') as HTMLElement).getAttribute('data-detent'),
    }
  })

for (const theme of ['papier', 'blau'] as const) {
  test(`member sheet shots (${theme})`, async ({ browser }) => {
    test.setTimeout(120_000)
    const member = await signUpMember(`Sheet ${theme}`)
    await completeMember(member)
    const context = await browser.newContext()
    const page = await context.newPage()
    await setTheme(page, theme)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signInWithSession(page, member)
    const clara = await idOf('clara@trappist.local')
    await page.goto(`/karte?mitglied=${clara}`)
    await expect(page.getByTestId('member.sheet')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('member.name')).toHaveText('Clara Weber')
    await page.waitForTimeout(1200)

    const shot = async (name: string) => {
      await page.screenshot({ path: join(OUT, `${theme}-${name}.png`) })
      return dim(page)
    }

    // Opens at medium: the head above the action footer, the map behind the dim.
    expect(await shot('1-medium')).toMatchObject({ opacity: '1', detent: 'medium' })

    // A finger up on the content grows it to large.
    const box = (await page.getByTestId('member.scroll').boundingBox())!
    const x = box.x + box.width / 2
    const at = box.y + 140
    const grew = await touchDrag(page, { x, y: at }, -320)
    expect(grew.taken).toBeGreaterThan(0)
    await page.waitForTimeout(900)
    expect(await shot('2-large')).toMatchObject({ opacity: '1', detent: 'large' })

    // The content scrolls: the books, and the dim behind them.
    await page.getByTestId('member.scroll').evaluate((el) => (el.scrollTop = 900))
    await page.waitForTimeout(400)
    expect(await shot('3-scrolled')).toMatchObject({ opacity: '1', detent: 'large' })

    // The reported flicker: at its top, a pull that springs back to large — the detent does not
    // change, so nothing rewrites the dim. It has to stand (before r10 it was gone from here on).
    await page.getByTestId('member.scroll').evaluate((el) => (el.scrollTop = 0))
    await page.waitForTimeout(300)
    const pulled = await touchDrag(page, { x, y: at }, 70)
    expect(pulled.taken).toBeGreaterThan(0)
    await page.waitForTimeout(900)
    expect(await shot('4-after-pull')).toMatchObject({ opacity: '1', detent: 'large' })

    // And a scroll afterwards, with the dim still there (the state it never came back to).
    await page.getByTestId('member.scroll').evaluate((el) => (el.scrollTop = 300))
    await page.waitForTimeout(400)
    expect(await shot('5-scrolled-again')).toMatchObject({ opacity: '1', detent: 'large' })

    await context.close()
  })
}
