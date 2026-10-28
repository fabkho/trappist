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

    // Down to the drawing of the chat's reply — the item whose loop the motion script records.
    // (Only the notes that carry it: the 1.21.0 one does, the 1.25.0 one does not.)
    if (await page.locator('[data-art="chat-reply"]').count()) {
      await page.locator('[data-art="chat-reply"]').scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      await shot('2-chat-antwort')
    }

    // The poll's drawing (1.25.0 and later), held at two moments of its loop: the tick before the vote and
    // the result after it. The loop is 3 × `wave` (4800 ms); pausing every animation inside the panel at a
    // fixed time makes the frame the same on every run.
    const polls = page.locator('[data-art="feed-polls"]')
    if (await polls.count()) {
      await polls.scrollIntoViewIfNeeded()
      for (const [name, ms] of [['3-umfrage-tick', 1800], ['4-umfrage-ergebnis', 3600]] as const) {
        await polls.evaluate((el, t) => el.getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = t }), ms)
        await page.waitForTimeout(200)
        await shot(name)
      }
    }

    // The 1.28.0 drawings, each held at the moments of its loop that carry its point (the loop is 3 × `wave`,
    // 4800 ms): before and after the tap, before and after the other pin lights up, the profile piece and its
    // card, the list before and after the message. Paused at a fixed time, the frame is the same on every run.
    const frames = [
      ['feed-books', '5-buecher', [['vorher', 400], ['dabei', 3400]]],
      ['two-places', '6-zwei-orte', [['linie', 2000], ['nah', 3400]]],
      ['profile-recommend', '7-profil', [['karte', 3400]]],
      ['chat-order', '8-chat-reihenfolge', [['vorher', 400], ['nachher', 3400]]],
      ['group-chat', '9-gruppenchat', [['vorher', 400], ['nachricht', 3400]]],
      ['buddy-read', '10-buddy-read', [['verborgen', 400], ['offen', 3400]]],
    ] as const
    for (const [art, name, times] of frames) {
      const drawing = page.locator(`[data-art="${art}"]`)
      if (!(await drawing.count())) continue
      await drawing.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(300)
      for (const [moment, ms] of times) {
        await drawing.evaluate((el, t) => el.getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = t }), ms)
        await page.waitForTimeout(200)
        await shot(`${name}-${moment}`)
      }
    }

    await context.close()
  }
})
