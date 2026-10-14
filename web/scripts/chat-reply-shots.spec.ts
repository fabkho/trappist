import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// Chat screenshots (owner's round r10, replying to one message): 390 × 844 in Papier and Blau into
// CHAT_REPLY_SHOTS, plus a short recording of the swipe → answer flow. A script, not a test
// (run: playwright test -c playwright.guide.config.ts chat-reply-shots).
const OUT = process.env.CHAT_REPLY_SHOTS || '/tmp/chat-reply-shots'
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

/**
 * A finger on a bubble that goes right: the pointer events the phone would send, so the gesture
 * (and the picture of it) is the app's own. `hold` keeps the finger down for a screenshot in the
 * middle of the swipe.
 */
async function swipe(target: Locator, dx: number, steps = 8) {
  const box = await target.boundingBox()
  if (!box) throw new Error('the bubble has no box')
  const y = box.y + box.height / 2
  const x = box.x + 24
  const init = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 }
  await target.dispatchEvent('pointerdown', { ...init, clientX: x, clientY: y })
  for (let step = 1; step <= steps; step++) {
    await target.dispatchEvent('pointermove', { ...init, clientX: x + (dx * step) / steps, clientY: y })
    await target.page().waitForTimeout(35)
  }
}

async function release(target: Locator) {
  await target.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 0, clientY: 0 })
}

for (const theme of ['papier', 'blau'] as const) {
  // One test per theme: a clean context and its own clock (the second load of the dev server
  // takes its time, and a shared test would spend the first theme's minutes on it).
  test(`chat reply shots (${theme})`, async ({ browser }) => {
      test.setTimeout(180_000)
      // A pair of its own per theme: the thread is the seeded one, nothing left over from before.
      const [ida, berit]: [Member, Member] = await Promise.all([
        signUpMember('Ida Schreiberin'),
        signUpMember('Berit Leserin'),
      ])
      await Promise.all([completeMember(ida), completeMember(berit)])
      const conversation = await connectMembers(ida, berit)

      // Berit writes four, Ida one: the owner's picture — answering one of the four.
      const hers = createChat(berit.client)
      const mine = createChat(ida.client)
      const say = async (chat: typeof hers, body: string) => {
        const sent = await chat.send(conversation, body, newClientId())
        if (sent.error) throw new Error(sent.error)
        return sent.data.id
      }
      await say(hers, 'Guten Morgen! Ich habe gestern „Der Schwarm“ angefangen.')
      await say(hers, 'Kennst du das? Es zieht sich am Anfang, aber dann …')
      await say(hers, 'Wir lesen es ab Freitag zusammen, zwei Kapitel pro Tag.')
      await say(hers, 'Bist du dabei?')
      const idas = await say(mine, 'Ich freue mich schon! Bis Freitag.')
      // And her answer to it: a received bubble with a quote of Ida's own message.
      const quoted = await hers.send(conversation, 'Super, dann bis Freitag!', newClientId(), idas)
      if (quoted.error) throw new Error(quoted.error)

      const context = await browser.newContext({
        ...test.info().project.use,
        ...(theme === 'papier' ? { recordVideo: { dir: join(OUT, 'video') } } : {}),
      })
      const page = await context.newPage()
      await setTheme(page, theme)
      await signInWithSession(page, ida)
      const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

      await page.goto(`/friends/${conversation}`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await page.waitForTimeout(700)

      // 1. Mid-swipe on one of her four: the bubble has followed the finger, the arrow is there.
      // The finger is on the bubble itself (the gesture is the holder's, and the bubble is inside it).
      const third = page.getByTestId('chat.message').filter({ hasText: 'zwei Kapitel pro Tag' }).getByTestId('chat.bubble').first()
      await swipe(third, 52)
      await shot('1-schwung-pfeil')
      await release(third)
      await page.waitForTimeout(400)

      // 2. Past the threshold and let go: the composer stands ready with the quote over it.
      await swipe(third, 120)
      await release(third)
      await expect(page.getByTestId('chat.quoteBar')).toBeVisible()
      await page.waitForTimeout(400)
      await shot('2-zitat-leiste')

      // 3. The answer goes out with the quote inside its bubble (and Berit's answer to Ida above it).
      await page.getByTestId('chat.input').fill('Ja! Ich lese mit — bis Freitag.')
      await page.getByTestId('chat.send').click()
      await expect(page.getByTestId('chat.message').filter({ hasText: 'Ich lese mit' })).toBeVisible()
      await page.waitForTimeout(900)
      await shot('3-antwort-mit-zitat')

      // 4. A tap on the quote jumps to the message it answers and rings it (docs/MOTION.md, "Quote").
      const herQuote = page.getByTestId('chat.message').filter({ hasText: 'Super, dann bis Freitag' }).getByTestId('chat.quote').first()
      await herQuote.click()
      await page.waitForTimeout(260)
      await shot('4-zitat-sprung')

      const video = page.video()
      await context.close()
      if (video) await video.saveAs(join(OUT, `schwung-antwort-${theme}.webm`))
  })
}
