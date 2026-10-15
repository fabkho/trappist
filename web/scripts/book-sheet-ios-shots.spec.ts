import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newBookDraft, newPostId } from '../app/data/feed'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

/**
 * 1.28.0, the book sheet from a Feed post on an iPhone: the owner's installed app left the visual viewport short
 * (iOS 26 after a keyboard, no field focused), UiSheet read that as a keyboard and rose by it, its body clipped. This
 * stands the state in (`window.visualViewport.height` 204 short, as on the device) and shoots the sheets of the Feed
 * at 390 × 844 and 430 × 932: before the fix they rise, after it they sit on the bottom edge. A script, not a test
 * (run: playwright test -c playwright.guide.config.ts book-sheet-ios-shots; SHEET_SHOTS names the folder).
 */
const OUT = process.env.SHEET_SHOTS || '/tmp/book-sheet-ios'
const TAG = process.env.SHEET_TAG || 'after'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

/** The visual viewport as iOS 26 left it after a keyboard: shorter than the layout viewport by `SHORT`, nothing focused. */
const SHORT = 204
async function strand(page: Page) {
  await page.addInitScript((short) => {
    const vv = window.visualViewport!
    Object.defineProperty(vv, 'height', { get: () => (window as unknown as { __strand?: boolean }).__strand ? window.innerHeight - short : window.innerHeight })
  }, SHORT)
}

for (const size of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`book sheet ${size.width}`, async ({ browser }) => {
    test.setTimeout(240_000)
    const ida = await signUpMember('Ida Brandt')
    const lena = await signUpMember('Lena Voss')
    const berit = await signUpMember('Berit Kaiser')
    for (const m of [ida, lena, berit]) await completeMember(m)
    const post = await createFeed(ida.client).createBook(newPostId(), 'all', 'Seit zwei Wochen jeden Abend ein Kapitel.', {
      ...newBookDraft(),
      status: 'reading',
      page: '320',
      pageCount: '1008',
      book: { title: 'The Nightingale', author: 'Kristin Hannah', source: null, isbn: null, blurb: 'A #1 New York Times bestseller and Wall Street Journal Best Book of the Year, this unforgettable novel of love and strength in the face of war has enthralled a generation.' },
    })
    if (post.error) throw new Error(post.error)
    const call = await createFeed(lena.client).createBook(newPostId(), 'all', 'Wer liest mit?', { ...newBookDraft(), status: 'buddy', book: { title: 'Homo faber', author: 'Max Frisch', source: null, isbn: null, blurb: null }, startsOn: new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10) })
    if (call.error) throw new Error(call.error)
    await createFeed(ida.client).joinBook(call.data.id)

    for (const theme of ['papier', 'blau']) {
      const context = await browser.newContext({ ...test.info().project.use, viewport: size })
      const page = await context.newPage()
      await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
      await strand(page)
      await signInWithSession(page, berit)
      await page.goto('/feed')
      await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
      await page.evaluate(() => ((window as unknown as { __strand?: boolean }).__strand = true))
      const shot = (name: string) => page.screenshot({ path: join(OUT, `${TAG}-${size.width}-${theme}-${name}.png`) })

      await page.getByTestId('feed.post').filter({ hasText: 'Nightingale' }).first().getByTestId('feed.book').click()
      await expect(page.getByTestId('book.sheet')).toBeVisible()
      await page.waitForTimeout(900)
      await shot('buchblatt')
      const box = await page.getByTestId('book.sheet').boundingBox()
      console.log(TAG, size.width, theme, 'book sheet bottom', box && box.y + box.height, 'of', size.height)
      await page.getByTestId('book.sheet').getByRole('button', { name: 'Fertig' }).click()
      await page.waitForTimeout(600)

      await page.getByTestId('feed.post').filter({ hasText: 'Homo faber' }).first().getByTestId('feed.bookJoiners').click()
      await expect(page.getByTestId('feed.joinersSheet')).toBeVisible()
      await page.waitForTimeout(900)
      await shot('wer-liest-mit')
      await context.close()
    }
  })
}
