import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newPostId, newPollDraft, type PollDraft } from '../app/data/feed'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

/**
 * Polls (wave F4): 390 × 844 in Papier and Blau into FEED_SHOTS — a poll before the vote, with a tick, after the vote, a
 * multi-select poll with books as answers, the creator's total and „Wer hat was gewählt?“, a closed poll, and the composer.
 * A script, not a test (run: playwright test -c playwright.guide.config.ts feed-polls-shots).
 */
const OUT = process.env.FEED_SHOTS || '/tmp/feed-polls-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

const text = (label: string): PollDraft['options'][number] => ({ key: label, label, book: null })
const book = (title: string, author: string): PollDraft['options'][number] => ({ key: title, label: '', book: { title, author, source: null } })
const draft = (question: string, options: PollDraft['options'], extra: Partial<PollDraft> = {}): PollDraft => ({ ...newPollDraft(), question, options, ...extra })

test('feed poll shots', async ({ browser }) => {
  test.setTimeout(300_000)
  const ida = await signUpMember('Ida Brandt')
  const berit = await signUpMember('Berit Kaiser')
  const clara = await signUpMember('Clara Voss')
  const dora = await signUpMember('Dora Lenz')
  for (const m of [ida, berit, clara, dora]) await completeMember(m)

  for (const theme of ['papier', 'blau'] as const) {
    const t = theme === 'papier' ? 'P' : 'B'
    const feed = (m: typeof ida) => createFeed(m.client)
    const make = async (m: typeof ida, d: PollDraft) => {
      const r = await feed(m).createPoll(newPostId(), 'all', d)
      if (r.error) throw new Error(r.error)
      return r.data.id
    }
    const day = new Date(Date.now() + 2 * 24 * 3600_000)
    const pad = (n: number) => String(n).padStart(2, '0')
    const ends = { endsOn: true, day: `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`, time: '18:00' }

    // Oldest first.
    const closed = await make(ida, draft(`Welches Cover ${t}: Hardcover oder Taschenbuch?`, [text('Hardcover'), text('Taschenbuch')]))
    await feed(berit).vote(closed, [(await feed(berit).post(closed)).data!.poll!.options[0]!.id])
    await feed(clara).vote(closed, [(await feed(clara).post(closed)).data!.poll!.options[0]!.id])
    await feed(dora).vote(closed, [(await feed(dora).post(closed)).data!.poll!.options[1]!.id])
    await feed(ida).endPoll(closed)

    const books = await make(ida, draft(`Was lesen wir im Dezember? ${t}`, [book('Emma', 'Jane Austen'), book('Krieg und Frieden', 'Lew Tolstoi'), book('Unendlicher Spaß', 'David Foster Wallace')], { multi: true, ...ends }))
    const opts = (await feed(berit).post(books)).data!.poll!.options
    await feed(berit).vote(books, [opts[0]!.id, opts[2]!.id])
    await feed(clara).vote(books, [opts[0]!.id])
    await feed(dora).vote(books, [opts[1]!.id, opts[0]!.id])

    await make(ida, draft(`Lesen am Wochenende ${t}: Papier, E-Reader oder Hörbuch?`, [text('Papier, immer'), text('E-Reader'), text('Hörbuch beim Spazieren')], ends))

    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, berit)
    await page.goto('/feed')
    const card = (q: string) => page.getByTestId('feed.post').filter({ hasText: q })
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${theme}-${name}.png`) })

    // Before the vote: the answers and no result.
    const open = card(`Wochenende ${t}:`)
    await expect(open).toBeVisible()
    await expect(open.getByTestId('feed.pollBar')).toHaveCount(0)
    await open.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await shot('1-umfrage-vor-der-stimme')
    await open.getByTestId('feed.pollOption').nth(1).click()
    await page.waitForTimeout(300)
    await shot('2-umfrage-gewaehlt')
    await open.getByTestId('feed.pollVote').click()
    await expect(open.getByTestId('feed.pollBar')).toHaveCount(3)
    await page.waitForTimeout(400)
    await shot('3-umfrage-ergebnis')

    // She voted on the book poll already (several answers, with covers).
    const multi = card(`Dezember? ${t}`)
    await multi.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await shot('4-umfrage-buecher')
    const done = card(`Welches Cover ${t}`)
    await done.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await shot('5-umfrage-beendet')
    await context.close()

    // The creator: her total opens who chose what.
    const own = await browser.newContext({ ...test.info().project.use })
    const mine = await own.newPage()
    await setTheme(mine, theme)
    await signInWithSession(mine, ida)
    await mine.goto('/feed')
    const mineCard = mine.getByTestId('feed.post').filter({ hasText: `Dezember? ${t}` })
    await mineCard.scrollIntoViewIfNeeded()
    await mine.waitForTimeout(400)
    await mine.screenshot({ path: join(OUT, `${theme}-6-umfrage-ersteller.png`) })
    await mineCard.getByTestId('feed.pollVoters').click()
    await expect(mine.getByTestId('feed.votersSheet')).toBeVisible()
    await expect(mine.getByTestId('feed.voter').first()).toBeVisible()
    await mine.waitForTimeout(700)
    await mine.screenshot({ path: join(OUT, `${theme}-7-wer-hat-was-gewaehlt.png`) })
    await mine.getByTestId('feed.votersSheet').getByRole('button', { name: 'Fertig' }).click()

    // The composer: empty, then filled.
    await mine.evaluate(() => window.scrollTo(0, 0))
    await mine.getByTestId('feed.compose').click()
    await expect(mine.getByTestId('feed.composer')).toBeVisible()
    await mine.getByTestId('feed.kind.poll').click()
    await expect(mine.getByTestId('feed.composerPoll')).toBeVisible()
    await mine.waitForTimeout(500)
    await mine.screenshot({ path: join(OUT, `${theme}-8-verfassen-umfrage.png`) })
    await mine.getByTestId('feed.pollQuestionInput').fill('Wer liest im Januar mit?')
    const inputs = mine.getByTestId('feed.pollDraftInput')
    await inputs.nth(0).fill('Ich, gern!')
    await inputs.nth(1).fill('Leider nicht')
    await mine.getByTestId('feed.pollEnds').click()
    await mine.waitForTimeout(500)
    await mine.getByTestId('feed.composerPoll').evaluate((el) => el.scrollIntoView({ block: 'end' }))
    await mine.screenshot({ path: join(OUT, `${theme}-9-verfassen-umfrage-gefuellt.png`) })
    await own.close()
  }
})
