import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { createFeed, newBookDraft, newPostId } from '../app/data/feed'
import { completeMember, signUpMember, type Member } from '../tests/support/member'

/**
 * A call's group chat from the first sentence to the chat (docs/plans/groups.md, G6; written to docs/screenshots/groups-g6,
 * git-ignored: never committed), 390 × 844, both themes: the card before „Ich bin dabei“ (mock g8), the author before anybody is
 * dabei (g9), with „Gruppenchat erstellen“ (g16) and its question, the invitation in Friends (g17), the prompt (g18) from the
 * push's `?gruppenchat` and after a late „Ich bin dabei“, „Nicht jetzt“, „Gruppenchat beitreten“ in one tap, „Wer liest mit?“
 * with „im Chat“, the author's „⋯“ with D17's closing (g15) and the closed line, the question before leaving the read. It also
 * asserts what each screen says, so it is a flow as well as a set of pictures. A script, not a test; run from `web/` against a
 * stack of your own:
 *
 *   E2E_PORT=3101 pnpm exec playwright test -c playwright.shots.config.ts scripts/groups-g6-shots.spec.ts
 */
const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-g6', import.meta.url))
test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

test('a call becomes a group', async ({ browser }) => {
  mkdirSync(DIR, { recursive: true })
  const made: Member[] = []
  for (const n of ['Mira Schmidt', 'Lena Brandt', 'Sofia Mohr', 'Greta Voss', 'Clara Keller']) {
    const m = await signUpMember(n)
    await completeMember(m)
    made.push(m)
  }
  const [mira, lena, sofia, greta, clara] = made as [Member, Member, Member, Member, Member]
  const feed = (m: Member) => createFeed(m.client)

  for (const theme of ['blau', 'papier'] as const) {
    const post = await feed(mira).createBook(newPostId(), 'all', 'Wer liest mit? Effi Briest, ab nächster Woche, ein Kapitel pro Abend.', {
      ...newBookDraft(),
      status: 'buddy',
      book: { title: 'Effi Briest', author: 'Theodor Fontane', source: null, isbn: null, blurb: null },
    })
    if (post.error) throw new Error(post.error)
    const id = post.data.id

    const open = async (who: Member, path: string, ready: string) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
      const page = await context.newPage()
      await signInWithSession(page, who)
      await page.addInitScript((value) => window.localStorage.setItem('bookretreats.theme', value), theme)
      await page.goto(path)
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
      await page.waitForTimeout(1200)
      return { page, context }
    }
    const shot = async (page: Page, name: string) => {
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(DIR, `${name}-${theme}.png`) })
    }
    const post$ = (page: Page) => page.getByTestId('feed.bookPost').first()
    const call = (who: Member, query = '') => open(who, `/feed/${id}${query}`, '[data-testid="feed.bookPost"]')

    // g8: not joined, no chat button. g9: the author before anybody is dabei.
    {
      const { page, context } = await call(clara)
      await expect(page.getByTestId('feed.bookChat')).toHaveCount(0)
      await shot(page, 'g8-not-joined')
      await context.close()
    }
    {
      const { page, context } = await call(mira)
      await expect(page.getByTestId('feed.bookChatNone')).toContainText('Erstellen kannst du ihn, sobald jemand dabei ist.')
      await expect(page.getByTestId('feed.bookChatCreate')).toHaveCount(0)
      await shot(page, 'g9-author-nobody')
      await context.close()
    }

    for (const m of [lena, sofia, greta]) await feed(m).joinBook(id)

    // g16: the author may create it; the question; the group.
    let group = ''
    {
      const { page, context } = await call(mira)
      await expect(page.getByTestId('feed.bookChatInvites')).toHaveText('Lena, Sofia und Greta bekommen eine Einladung.')
      await shot(page, 'g16-author-create')
      await page.getByTestId('feed.bookChatCreate').click()
      await expect(page.getByTestId('feed.createChatAsk')).toBeVisible()
      await shot(page, 'g16-author-create-ask')
      await page.getByTestId('feed.createChatAsk.confirm').click()
      await page.waitForURL(/\/friends\/[0-9a-f-]{36}/, { timeout: 30_000 })
      group = page.url().split('/friends/')[1]!.split('?')[0]!
      await page.waitForTimeout(1500)
      await shot(page, 'chat-first-line')
      await context.close()
    }
    {
      const { page, context } = await call(mira)
      await expect(page.getByTestId('feed.bookChatOpen')).toHaveText('Gruppenchat öffnen')
      await context.close()
    }

    // g17: the invitation in Friends. g18: the prompt from the push. „Beitreten“ opens the chat.
    {
      const { page, context } = await open(lena, '/friends', '[data-testid="inbox.invitation"]')
      await expect(page.getByTestId('inbox.invitationText')).toContainText('Mira hat einen Gruppenchat für „Effi Briest“ eröffnet.')
      await shot(page, 'g17-invitation-friends')
      await context.close()
    }
    {
      const { page, context } = await call(lena, '?gruppenchat')
      await expect(page.getByTestId('feed.chatPrompt')).toBeVisible()
      await page.waitForTimeout(800)
      await shot(page, 'g18-prompt-push')
      await page.getByTestId('feed.chatPromptJoin').click()
      await page.waitForURL(new RegExp(`/friends/${group}`), { timeout: 30_000 })
      await context.close()
    }
    // One tap on the call joins, no prompt in between.
    {
      const { page, context } = await call(sofia)
      await expect(page.getByTestId('feed.bookChatJoin')).toHaveText('Gruppenchat beitreten')
      await shot(page, 'g6-joined-invited')
      await page.getByTestId('feed.bookChatJoin').click()
      await page.waitForURL(new RegExp(`/friends/${group}`), { timeout: 30_000 })
      await context.close()
    }
    // „Nicht jetzt“ leaves the button and the row in Friends goes.
    {
      const { page, context } = await call(greta, '?gruppenchat')
      await expect(page.getByTestId('feed.chatPrompt')).toBeVisible()
      await page.getByTestId('feed.chatPromptLater').click()
      await expect(page.getByTestId('feed.chatPrompt')).toHaveCount(0)
      await expect(page.getByTestId('feed.bookChatJoin')).toBeVisible()
      await shot(page, 'g18-not-now-button-stays')
      await page.goto('/friends')
      await expect(page.getByTestId('inbox.invitation')).toHaveCount(0)
      await context.close()
    }
    // A late „Ich bin dabei“: the prompt rises at once.
    {
      const { page, context } = await call(clara)
      await page.getByTestId('feed.bookJoin').click()
      await expect(page.getByTestId('feed.chatPrompt')).toBeVisible()
      await page.waitForTimeout(800)
      await shot(page, 'g18-prompt-late-join')
      await page.getByTestId('feed.chatPromptLater').click()
      await expect(page.getByTestId('feed.bookChatJoin')).toBeVisible()
      await context.close()
    }
    // In the chat: „Zum Gruppenchat“, and the question before taking „Ich bin dabei“ back.
    {
      const { page, context } = await call(sofia)
      await expect(page.getByTestId('feed.bookChatEnter')).toHaveText('Zum Gruppenchat')
      await shot(page, 'g6-in-the-group')
      await page.getByTestId('feed.bookJoin').click()
      await expect(page.getByTestId('feed.leaveReadAsk')).toContainText('Du verlässt damit auch den Gruppenchat.')
      await shot(page, 'leave-read-ask')
      await context.close()
    }
    // The author's sheet: „im Chat“ after the ones who are in, nothing after the others.
    {
      const { page, context } = await call(mira)
      await page.getByTestId('feed.bookJoiners').click()
      await expect(page.getByTestId('feed.joinersList')).toBeVisible()
      const rows = page.getByTestId('feed.joiner')
      await expect(rows).toHaveCount(4)
      await expect(page.getByTestId('feed.joinersList').getByText('im Chat')).toHaveCount(2)
      await shot(page, 'sheet-im-chat')
      await context.close()
    }
    // g15: her „⋯“, D17's closing, and what a joiner then reads.
    {
      const { page, context } = await open(mira, '/feed', `[data-testid="feed.post"]:has-text("Effi Briest")`)
      await page.getByTestId('feed.post').filter({ hasText: 'Effi Briest' }).first().getByTestId('feed.menu').click()
      await expect(page.getByTestId('feed.chatClose')).toBeVisible()
      await shot(page, 'g15-menu-close')
      await page.getByTestId('feed.chatClose').click()
      await expect(page.getByTestId('feed.menuSheet')).toHaveCount(0)
      await context.close()
    }
    {
      const { page, context } = await call(clara)
      await expect(page.getByTestId('feed.bookChatClosed')).toHaveText('Der Gruppenchat nimmt gerade niemanden neu auf.')
      await shot(page, 'closed-line')
      await context.close()
    }
    await feed(mira).setBookChat(id, true)
  }
})
