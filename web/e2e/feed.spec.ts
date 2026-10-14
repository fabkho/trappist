import { randomUUID } from 'node:crypto'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * The Feed, waves F1 and F2 (docs/plans/feed.md; later waves add a step each): Anna writes a post for „Nur Freunde“ and one for
 * „Alle“ and edits the first („bearbeitet“); Berit, her friend, sees both and reacts; Clara, who is nobody's friend,
 * sees only the one for all; Olga (the Orga) pins the „Alle“ post, and Clara sees the pinned card and the dot on the
 * Feed tab until she opens it; Clara reports the post. F2: Berit comments on Anna's post through the comment bar (the
 * chat's composer), Anna answers her under it („Antwort an …“), and Berit sees the answer one level in. One journey; who sees what in every combination is the
 * database's own test (supabase/tests/feed_test.sql), the store's rules are tests/feed-store.test.ts.
 * Fresh members, connected through the data layer; each in her own browser context.
 */

function uniqueName(first: string): string {
  const letters = randomUUID().replace(/[^a-f]/g, '').slice(0, 7)
  return `${first} ${letters.charAt(0).toUpperCase()}${letters.slice(1) || 'abc'}`
}

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

async function openFeed(page: Page) {
  await page.goto('/feed')
  await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
}

const card = (page: Page, text: string) => page.getByTestId('feed.post').filter({ hasText: text })

async function write(page: Page, text: string, who: 'all' | 'friends') {
  await page.getByTestId('feed.compose').click()
  await page.getByTestId('feed.composerText').fill(text)
  await page.getByTestId(`feed.visibility.${who}`).click()
  await page.getByTestId('feed.composer.action').click()
  await expect(card(page, text)).toBeVisible()
}

test('Feed: a friends-only post reaches her friend and nobody else, the Orga pins an announcement, a post is reported', async ({ browser }) => {
  const [anna, berit, clara, olga] = await Promise.all([
    signUpMember(uniqueName('Anna')),
    signUpMember(uniqueName('Berit')),
    signUpMember(uniqueName('Clara')),
    signUpMember(uniqueName('Olga')),
  ])
  await Promise.all([completeMember(anna), completeMember(berit), completeMember(clara), completeMember(olga)])
  await connectMembers(anna, berit)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [olga.id])

  const friendsText = `Nur für euch ${randomUUID().slice(0, 6)}`
  const allText = `Wer liest mit ${randomUUID().slice(0, 6)}`

  // Anna writes both, newest on top, and edits the first.
  const a = await contextFor(browser, anna)
  await openFeed(a.page)
  await write(a.page, friendsText, 'friends')
  await expect(card(a.page, friendsText).getByTestId('feed.visibility')).toHaveText('Nur Freunde')
  await write(a.page, allText, 'all')
  await expect(a.page.getByTestId('feed.post').first()).toContainText(allText)
  const edited = `${friendsText} (verbessert)`
  await card(a.page, friendsText).getByTestId('feed.menu').click()
  await a.page.getByTestId('feed.edit').click()
  await a.page.getByTestId('feed.composerText').fill(edited)
  await a.page.getByTestId('feed.composer.action').click()
  await expect(card(a.page, edited).getByTestId('feed.edited')).toBeVisible()

  // Berit, her friend, sees both and reacts with 🔥.
  const b = await contextFor(browser, berit)
  await openFeed(b.page)
  await expect(card(b.page, edited)).toBeVisible()
  await expect(card(b.page, allText)).toBeVisible()
  await card(b.page, edited).getByTestId('feed.react').click()
  await b.page.locator('[data-testid="feed.reactionPick"][data-emoji="🔥"]').click()
  await expect(card(b.page, edited).getByTestId('feed.reactionCount')).toHaveText('1')
  // The count is optimistic: the database has it a moment later.
  await expect
    .poll(async () => (await sql<{ emoji: string }>('select emoji from public.feed_reactions where account_id = $1', [berit.id]))[0]?.emoji)
    .toBe('🔥')

  // F2: Berit comments on Anna's post from its page; Anna answers under it; Berit sees the answer one level in.
  const commentText = `Ich bin dabei ${randomUUID().slice(0, 6)}`
  const replyText = `Wie schön ${randomUUID().slice(0, 6)}`
  await card(b.page, allText).getByTestId('feed.open').click()
  await expect(b.page.getByTestId('feed.comments')).toHaveAttribute('data-status', 'ready')
  await b.page.getByTestId('feed.comment.input').fill(commentText)
  await b.page.getByTestId('feed.comment.send').click()
  await expect(b.page.getByTestId('feed.comment').filter({ hasText: commentText })).toBeVisible()
  await expect(b.page.getByTestId('feed.comment.input')).toHaveValue('')

  await a.page.reload()
  await expect(a.page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
  await expect(card(a.page, allText).getByTestId('feed.commentCount')).toHaveText('1')
  await card(a.page, allText).getByTestId('feed.open').click()
  const theirs = a.page.getByTestId('feed.comment').filter({ hasText: commentText })
  await expect(theirs).toBeVisible()
  await theirs.getByTestId('feed.commentReply').click()
  await expect(a.page.getByTestId('feed.comment.note')).toContainText('Antwort an')
  await a.page.getByTestId('feed.comment.input').fill(replyText)
  await a.page.getByTestId('feed.comment.send').click()
  await expect(a.page.locator('[data-testid="feed.comment"][data-reply]').filter({ hasText: replyText })).toBeVisible()
  await expect(a.page.getByTestId('feed.comment.note')).toHaveCount(0)

  await b.page.reload()
  await expect(b.page.locator('[data-testid="feed.comment"][data-reply]').filter({ hasText: replyText })).toBeVisible()

  // Clara, nobody's friend, sees the post for all and not the one for friends.
  const c = await contextFor(browser, clara)
  await openFeed(c.page)
  await expect(card(c.page, allText)).toBeVisible()
  await expect(card(c.page, edited)).toHaveCount(0)
  await c.page.getByTestId('feed.filter.friends').click()
  await expect(c.page.getByTestId('feed.emptyState')).toBeVisible()

  // Olga pins the post for all; the one for friends is not hers to pin (not in her feed at all).
  const o = await contextFor(browser, olga)
  await openFeed(o.page)
  await expect(card(o.page, edited)).toHaveCount(0)
  await card(o.page, allText).getByTestId('feed.menu').click()
  await o.page.getByTestId('feed.pin').click()
  await expect(o.page.getByTestId('feed.pinned')).toContainText(allText)

  // Clara sees the dot on the Feed tab until she opens it, and the pinned card above the list.
  await c.page.goto('/profil')
  await expect(c.page.getByTestId('tabs.feedDot')).toBeVisible()
  await c.page.getByTestId('tabs.feed').click()
  await expect(c.page.getByTestId('feed.pinned')).toContainText(allText)
  await c.page.getByTestId('tabs.profil').click()
  await expect(c.page.getByTestId('tabs.feedDot')).toHaveCount(0)

  // She reports the pinned post; the Orga's queue has it, with the text.
  await c.page.getByTestId('tabs.feed').click()
  await c.page.getByTestId('feed.pinned').getByTestId('feed.menu').click()
  await c.page.getByTestId('feed.report').click()
  await c.page.getByTestId('safety.reason.spam').click()
  await c.page.getByTestId('safety.reportSheet.action').click()
  await expect(c.page.getByTestId('safety.thanks')).toBeVisible()
  const [report] = await sql<{ excerpt: string; reason: string }>(
    'select excerpt, reason from public.reports where reporter_id = $1 and post_id is not null',
    [clara.id],
  )
  expect(report).toMatchObject({ excerpt: allText, reason: 'spam' })

  await Promise.all([a.context.close(), b.context.close(), c.context.close(), o.context.close()])
})
