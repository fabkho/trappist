import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// The motion of the richer sheet (r10-whats-new-rich, docs/MOTION.md): one turn of the chat-reply
// loop, frame by frame, into WHATS_NEW_SHOTS/motion-###.png. `ffmpeg` makes the short recording out
// of the frames (`-framerate 30`; 1600 ms / 30 fps = 48 frames). Chromium, because the loop is
// frozen and stepped there (`animation-play-state: paused` and a negative `animation-delay` per
// frame), so the recording is the loop itself and not whatever the screenshot cadence happened to
// catch. A script, not a test: `playwright test -c playwright.guide.config.ts whats-new-motion-shots`.
const OUT = process.env.WHATS_NEW_SHOTS || '/tmp/whats-new-shots'
mkdirSync(OUT, { recursive: true })

const FPS = 30
/** One turn of the loop: the app's own `wave` token, read from the running stylesheet (s or ms). */
const LOOP_MS = 1600

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, browserName: 'chromium', locale: 'de-DE', timezoneId: 'Europe/Berlin' })

test('the chat-reply loop', async ({ browser }) => {
  test.setTimeout(240_000)
  const ida = await signUpMember('Ida Bewegt')
  await completeMember(ida)
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await page.addInitScript(() => window.localStorage.setItem('bookretreats.theme', 'papier'))
  await signInWithSession(page, ida)

  await page.goto('/profil/einstellungen')
  await page.getByTestId('settings.whatsNew').click()
  await expect(page.getByTestId('whatsNew.notes')).toBeVisible()
  await page.locator('[data-art="chat-reply"]').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1200)

  const frames = Math.round((LOOP_MS / 1000) * FPS)
  await page.addStyleTag({ content: '.bubble, .arrow, .jump { animation-play-state: paused !important; }' })
  for (let frame = 0; frame < frames; frame++) {
    await page.evaluate(
      ({ delay, phase }) => {
        for (const el of document.querySelectorAll('.bubble, .arrow, .jump')) {
          ;(el as HTMLElement).style.animationDelay = `-${(delay * phase).toFixed(1)}ms`
        }
      },
      { delay: LOOP_MS, phase: frame / frames },
    )
    await page.screenshot({ path: join(OUT, `motion-${String(frame).padStart(3, '0')}.png`) })
  }
  await context.close()
})
