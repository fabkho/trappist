import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newPostId } from '../app/data/feed'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

/**
 * The cut body and its „… mehr“ (r10-feed-more): 390 × 844 in Papier and Blau into FEED_SHOTS — a long post with
 * paragraphs cut at ten lines (the cue on its last line), a short post with paragraphs (nothing cut, no cue), and
 * the long one expanded in place. A script, not a test
 * (run: playwright test -c playwright.guide.config.ts feed-more-shots).
 */
const OUT = process.env.FEED_SHOTS || '/tmp/feed-more-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

const LONG = [
  'Sonntag, Regen, Stapel. Was liegt bei euch gerade auf dem Nachttisch?',
  'Bei mir sind es drei: „Effi Briest“ für die Leserunde, ein Sachbuch über Papier und ein Krimi, den ich seit gestern nicht weglegen kann.',
  'Die Leserunde läuft seit zwei Wochen, wir tauschen uns sonntags aus. Wer noch einsteigen möchte: wir fangen gerade erst an, zwei Kapitel pro Woche sind gut zu schaffen, und niemand muss vorlesen.',
  'Nächste Woche bringe ich die Kiste mit den doppelten Büchern mit, bedient euch einfach. Ich freue mich auf euch.',
].join('\n\n')

const SHORT = [
  'Heute nur kurz, ich habe „Der Zauberberg“ angefangen und bleibe das ganze Wochenende dran.',
  'Erstes Kapitel, dann ein Blick in den Stapel neben dem Sofa.',
  'Mehr am Sonntag.',
].join('\n\n')

const FILLER = ['Wer liest am Wochenende mit?', 'Ich suche noch ein Buch für den Zug.']

test('feed more shots', async ({ browser }) => {
  test.setTimeout(180_000)
  const ida = await signUpMember('Ida Brandt')
  await completeMember(ida)

  const post = async (body: string) => {
    const created = await createFeed(ida.client).create(newPostId(), 'all', body)
    if (created.error) throw new Error(created.error)
    return created.data.id
  }
  // Oldest first, so the long one is on top and the paragraph one sits under the fillers, a screen away.
  await post(SHORT)
  for (const body of FILLER) await post(body)
  await post(LONG)

  const card = (page: Page, text: string) => page.getByTestId('feed.post').filter({ hasText: text })

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    await page.goto('/feed')
    await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })

    // The long one: cut at ten lines, the cue on the last of them, though it is written in paragraphs.
    const long = card(page, 'Sonntag, Regen')
    await expect(long.getByTestId('feed.more')).toBeVisible()
    await expect(long.getByTestId('feed.more')).toHaveAttribute('aria-expanded', 'false')
    await long.scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await shot('1-mehr-lang')

    // The short one: paragraphs too, and nothing is cut, so there is no cue at all.
    const short = card(page, 'Heute nur kurz')
    await expect(short.getByTestId('feed.more')).toHaveCount(0)
    await short.scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await shot('2-absaetze-kurz')

    // Expanded in place: the whole text, its paragraphs back, and the way back.
    await long.scrollIntoViewIfNeeded()
    await long.getByTestId('feed.more').click()
    await expect(long.getByTestId('feed.more')).toHaveAttribute('aria-expanded', 'true')
    await expect(long.getByTestId('feed.more')).toHaveText('weniger')
    await page.waitForTimeout(500)
    await shot('3-aufgeklappt')

    await context.close()
  }
})
