import { expect, test, type Page } from '@playwright/test'
import { createConnections } from '../app/data/connections'
import { createInbox } from '../app/data/inbox'
import { createProfile } from '../app/data/profile'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * Friends on a phone (SPEC.md §4.4, #15; the tab was the Inbox, the test ids
 * keep its name): the request lifecycle in one journey. Bea has three requests
 * from Anna, Eva and Hilde and has asked Gerda herself: she declines Eva, takes her own
 * request to Gerda back (asked first), accepts Hilde on her member sheet and Anna in
 * Friends, and opens the chat; the old `/inbox` addresses still lead there. Members are
 * fresh and complete, made through the data layer; only the way in is driven through the
 * screens. The seeded dev account is not used. Who may ask whom, and the refusals, are rules
 * (tests/connection-rules.test.ts, supabase/tests/connections_test.sql); order, unread counts,
 * the empty state and the live move-up of a row are tests/inbox.test.ts and tests/inbox-store.test.ts.
 */

/** A complete member of the test's own. */
async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

/** Signs `m` in through the form, reading the code out of the mailbox. */
async function signIn(page: Page, m: Member) {
  await seedFeatureIntroSeen(page, m.id)
  // The dev server's Nuxt DevTools bar sits over the bottom of the screen, where the tab bar is.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '#nuxt-devtools-container { display: none !important; }'
      document.head.append(style)
    })
  })
  await emailCooldown()
  const before = await mailCount(m.email)
  await page.goto('/')
  await page.getByTestId('signIn.email').fill(m.email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  for (let i = 0; i < 50 && (await mailCount(m.email)) === before; i++) await sleep(200)
  await page.getByTestId('verify.code').fill(await readMailedCode(m.email))
  await expect(page).toHaveURL(/\/karte$/)
  await expect(page.getByTestId('tabs.bar')).toBeVisible()
}

async function inboxOf(page: Page) {
  await page.getByTestId('tabs.inbox').click()
  await expect(page).toHaveURL(/\/friends$/)
}

const tile = (page: Page, name: string) => page.getByTestId('inbox.conversation').filter({ hasText: name })
const request = (page: Page, name: string) => page.getByTestId('inbox.request').filter({ hasText: name })
const sent = (page: Page, name: string) => page.getByTestId('inbox.sent').filter({ hasText: name })

/** Reads the inbox as `m` does, for what the database says. */
async function inboxData(m: Member) {
  const result = await createInbox(m.client).inbox()
  if (result.error !== null) throw new Error(result.error)
  return result.data
}

test('a request is accepted in Friends or on the sheet, declined, or taken back, and the chat opens', async ({ page }) => {
  test.setTimeout(60_000)
  const bea = await member('Bea Annahme')
  const [anna, eva, hilde, gerda] = [await member('Anna Fragt'), await member('Eva Fragt'), await member('Hilde Fragt'), await member('Gerda Gefragt')]
  for (const asker of [anna, eva, hilde]) expect((await createConnections(asker.client).request(bea.id)).error).toBeNull()
  expect((await createConnections(bea.client).request(gerda.id)).error).toBeNull()
  // Anna's links: only a member she is connected with sees them (checked at the end).
  const links = await createProfile(anna.client).setHandles({
    instagram: 'anna.liest',
    goodreads: 'https://www.goodreads.com/annaliest',
    reado: null,
    fable: null,
    bookie: null,
    tiktok: null,
  })
  expect(links.error).toBeNull()

  // Friends is read in the background once she is in (the shell, when idle): by the time she taps
  // the tab there is no skeleton, the requests are simply there.
  const preloaded = page.waitForResponse((r) => r.url().includes('/rpc/member_suggestions'))
  await signIn(page, bea)
  await preloaded
  await page.getByTestId('tabs.inbox').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(page.getByTestId('inbox.skeleton')).toHaveCount(0)
  for (const name of ['Anna Fragt', 'Eva Fragt', 'Hilde Fragt']) await expect(request(page, name)).toBeVisible()
  await expect(page.getByTestId('inbox.incoming')).toBeVisible()
  await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
  await expect(page.getByTestId('inbox.noConversations')).toBeVisible()

  // Declining removes the request for her, and nothing else appears: no conversation, no notice.
  await request(page, 'Eva Fragt').getByTestId('inbox.decline').click()
  await expect(request(page, 'Eva Fragt')).toHaveCount(0)
  await expect(request(page, 'Anna Fragt')).toBeVisible()
  await expect(page.getByTestId('inbox.conversation')).toHaveCount(0)
  // The screen did not wait for the database; Eva is not told: her request is still pending as far as she can see.
  await expect.poll(async () => (await inboxData(bea)).incoming.map((r) => r.name).sort()).toEqual(['Anna Fragt', 'Hilde Fragt'])
  expect((await createConnections(eva.client).state(bea.id)).data?.state).toBe('requested')

  // Withdrawing a request she sent asks first, and takes it back for both. Her sent requests are
  // one row of faces until she opens it.
  await expect(sent(page, 'Gerda Gefragt')).toHaveCount(0)
  await page.getByTestId('inbox.outgoing').click()
  await expect(page.getByTestId('inbox.outgoing')).toHaveAttribute('aria-expanded', 'true')
  await expect(sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton')).toHaveText('Angefragt')
  // "Behalten" leaves it as it was.
  await sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton').click()
  await expect(page.getByTestId('inbox.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
  await page.getByTestId('inbox.withdrawKeep').click()
  await expect(page.getByTestId('inbox.withdrawAsk')).toHaveCount(0)
  await expect(sent(page, 'Gerda Gefragt')).toBeVisible()
  await sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton').click()
  await page.getByTestId('inbox.withdrawConfirm').click()
  await expect(page.getByTestId('inbox.sent')).toHaveCount(0)
  await expect.poll(async () => (await inboxData(gerda)).incoming.length).toBe(0)
  await expect.poll(async () => (await inboxData(bea)).outgoing.length).toBe(0)

  // Annehmen on the request, from the member's sheet → Nachricht.
  await page.goto(`/karte?mitglied=${hilde.id}`)
  await expect(page.getByTestId('member.name')).toHaveText('Hilde Fragt')
  const actions = page.getByTestId('member.actions')
  await expect(actions).toHaveAttribute('data-state', 'incoming')
  await expect(page.getByTestId('member.accept')).toHaveText('Annehmen')
  await expect(page.getByTestId('member.decline')).toHaveText('Ablehnen')
  await page.getByTestId('member.accept').click()
  await expect(actions).toHaveAttribute('data-state', 'connected')
  await expect(page.getByTestId('member.message')).toBeVisible()
  // Really connected: a fresh read says so too.
  await page.reload()
  await expect(page.getByTestId('member.name')).toHaveText('Hilde Fragt')
  await expect(actions).toHaveAttribute('data-state', 'connected')

  // Annehmen in Friends: Anna is the one request left.
  await page.goto('/friends')
  await expect(request(page, 'Anna Fragt')).toBeVisible()
  await expect(tile(page, 'Hilde Fragt')).toBeVisible()
  await page.getByTestId('inbox.accept').click()

  // Optimistic: the request is gone and the conversation is there at once; no wait for the database.
  await expect(page.getByTestId('inbox.request')).toHaveCount(0)
  await expect(tile(page, 'Anna Fragt')).toBeVisible()
  await expect(tile(page, 'Anna Fragt').getByTestId('inbox.conversationPreview')).toHaveText('Ihr seid jetzt verbunden.')

  // Then the real conversation takes its place, and it opens.
  const link = tile(page, 'Anna Fragt').getByTestId('inbox.conversationLink')
  await expect(link).toBeVisible()
  const conversation = (await inboxData(bea)).conversations.find((c) => c.name === 'Anna Fragt')!.conversationId
  await expect(link).toHaveAttribute('href', `/friends/${conversation}`)
  // Nothing is waiting any more, and the system line is not news.
  await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
  await expect(page.getByTestId('inbox.incoming')).toHaveCount(0)

  // Anna sees the same conversation.
  expect((await inboxData(anna)).conversations.map((c) => c.conversationId)).toEqual([conversation])

  await link.click()
  await expect(page).toHaveURL(new RegExp(`/friends/${conversation}$`))
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText('Anna Fragt')

  // Back to Friends: what was there is there at once, no skeleton, read again quietly.
  await page.getByTestId('chat.back').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(page.getByTestId('inbox.skeleton')).toHaveCount(0)
  await expect(tile(page, 'Anna Fragt')).toBeVisible()

  // A push notification's old address (`/inbox/<id>`) opens the same chat, and `/inbox` Friends.
  await page.goto(`/inbox/${conversation}`)
  await expect(page).toHaveURL(new RegExp(`/friends/${conversation}$`))
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await page.goto('/inbox')
  await expect(page).toHaveURL(/\/friends$/)
  await expect(tile(page, 'Anna Fragt')).toBeVisible()

  // Connected now: her profile shows „Online“, one row per link, each a link out in a new tab.
  await page.goto(`/karte?mitglied=${anna.id}`)
  const instagram = page.getByTestId('profile.instagram')
  await expect(instagram).toContainText('@anna.liest')
  await expect(instagram).toHaveAttribute('href', 'https://instagram.com/anna.liest')
  await expect(instagram).toHaveAttribute('target', '_blank')
  await expect(page.getByTestId('profile.goodreads')).toContainText('Profil öffnen')
})
