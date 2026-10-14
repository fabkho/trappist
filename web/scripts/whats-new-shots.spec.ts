import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// Was ist neu, the richer sheet (r10-whats-new-rich): 390 × 844 in Papier and Blau into
// WHATS_NEW_SHOTS. The motion of the chat-reply drawing is its own script
// (`whats-new-motion-shots.spec.ts`), and `ffmpeg` makes the short recording out of its frames.
// A script, not a test: `playwright test -c playwright.guide.config.ts whats-new-shots`.
const OUT = process.env.WHATS_NEW_SHOTS || '/tmp/whats-new-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

test('was ist neu, rich', async ({ browser }) => {
  test.setTimeout(240_000)
  const ida = await signUpMember('Ida Neues')
  await completeMember(ida)

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    await page.goto('/profil/einstellungen')
    await page.getByTestId('settings.whatsNew').click()
    await expect(page.getByTestId('whatsNew.notes')).toBeVisible()
    await page.waitForTimeout(800)
    await shot('1-sheet-anfang')

    // The drawing of the Feed's comments, and the one of the chat's reply (the item the loop runs on).
    await page.locator('[data-art="feed-comments"]').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await shot('2-kommentare')
    await page.locator('[data-art="chat-reply"]').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await shot('3-chat-antwort')

    await context.close()
  }
})
