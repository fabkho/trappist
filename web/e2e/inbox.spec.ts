import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createConnections } from '../app/data/connections'
import { createInbox } from '../app/data/inbox'
import { createProfile } from '../app/data/profile'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'

/**
 * Friends on a phone (SPEC.md §4.4, #15; the tab was the Inbox, the test ids
 * keep its name): the empty state, and a request accepted, declined or
 * withdrawn; the old `/inbox` addresses still lead there. Members are fresh and complete, made through
 * the data layer; only the way in is driven through the screens. The seeded dev
 * account is not used. Order, unread counts and the live move-up of a row are
 * rules (tests/inbox.test.ts, tests/inbox-store.test.ts).
 */

/** A complete member of the test's own. */
async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

/** Signs `m` in through the form, reading the code out of the mailbox. */
async function signIn(page: Page, m: Member) {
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

/** A second device: its own context, signed in as `m`. */
async function otherDevice(browser: Browser, m: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...test.info().project.use })
  const page = await context.newPage()
  await signIn(page, m)
  return { context, page }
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

test.describe('nothing yet', () => {
  test('a new member sees the calm empty state, with a way to the map', async ({ page }) => {
    const lena = await member('Lena Leerstand')
    await signIn(page, lena)
    await inboxOf(page)

    await expect(page.getByTestId('tabs.inbox')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('shell.title')).toHaveCount(0)
    await expect(page.getByTestId('shell.date')).toHaveCount(0)
    await expect(page.getByTestId('inbox.emptyTitle')).toHaveText('Noch keine Nachrichten')
    await expect(page.getByTestId('inbox.empty')).toContainText(
      'Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche hier.',
    )
    // Nothing to count yet: no tally, no dot.
    await expect(page.getByTestId('inbox.unread')).toHaveCount(0)
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)

    await page.getByTestId('inbox.toMap').click()
    await expect(page).toHaveURL(/\/karte$/)
  })
})

test.describe('requests', () => {
  test('accepting moves the request to the conversations, and she can open the chat', async ({ page }) => {
    const bea = await member('Bea Annahme')
    const anna = await member('Anna Fragt')
    const asked = await createConnections(anna.client).request(bea.id)
    expect(asked.error).toBeNull()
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
    // the tab there is no skeleton, the request is simply there.
    const preloaded = page.waitForResponse((r) => r.url().includes('/rpc/member_suggestions'))
    await signIn(page, bea)
    await preloaded
    await page.getByTestId('tabs.inbox').click()
    await expect(page).toHaveURL(/\/friends$/)
    await expect(page.getByTestId('inbox.skeleton')).toHaveCount(0)
    await expect(request(page, 'Anna Fragt')).toBeVisible()
    await expect(page.getByTestId('inbox.incoming')).toBeVisible()
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
    await expect(page.getByTestId('inbox.noConversations')).toBeVisible()

    await page.getByTestId('inbox.accept').click()

    // Optimistic: the request is gone and the conversation is there at once; no wait for the database.
    await expect(page.getByTestId('inbox.request')).toHaveCount(0)
    await expect(tile(page, 'Anna Fragt')).toBeVisible()
    await expect(tile(page, 'Anna Fragt').getByTestId('inbox.conversationPreview')).toHaveText('Ihr seid jetzt verbunden.')

    // Then the real conversation takes its place, and it opens.
    const link = tile(page, 'Anna Fragt').getByTestId('inbox.conversationLink')
    await expect(link).toBeVisible()
    const conversation = (await inboxData(bea)).conversations[0]!.conversationId
    await expect(link).toHaveAttribute('href', `/friends/${conversation}`)
    // Nothing is waiting any more, and the system line is not news.
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
    await expect(page.getByTestId('inbox.incoming')).toHaveCount(0)

    // Anna sees the same conversation.
    expect((await inboxData(anna)).conversations.map((c) => c.conversationId)).toEqual([conversation])

    // And it opens.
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

  test('declining removes the request for her, while the one who asked still sees "Angefragt"', async ({
    page,
    browser,
  }) => {
    const dora = await member('Dora Lehnt')
    const eva = await member('Eva Fragt')
    expect((await createConnections(eva.client).request(dora.id)).error).toBeNull()

    await signIn(page, dora)
    await inboxOf(page)
    await expect(request(page, 'Eva Fragt')).toBeVisible()
    await page.getByTestId('inbox.decline').click()
    await expect(page.getByTestId('inbox.request')).toHaveCount(0)
    // Nothing else appears: no conversation, no notice.
    await expect(page.getByTestId('inbox.empty')).toBeVisible()
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
    // The screen did not wait for the database; once it has the answer, a reload shows the same.
    await expect.poll(async () => (await inboxData(dora)).incoming.length).toBe(0)
    await page.reload()
    await expect(page.getByTestId('inbox.empty')).toBeVisible()

    // Eva is not told: her request is still pending as far as she can see.
    const { context, page: evas } = await otherDevice(browser, eva)
    try {
      await inboxOf(evas)
      await evas.getByTestId('inbox.outgoing').click()
      await expect(sent(evas, 'Dora Lehnt').getByTestId('inbox.sentButton')).toHaveText('Angefragt')
      await expect(evas.getByTestId('inbox.conversation')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test('withdrawing a request she sent asks first, and takes it back for both', async ({ page }) => {
    const fine = await member('Fine Fragt')
    const gerda = await member('Gerda Gefragt')
    expect((await createConnections(fine.client).request(gerda.id)).error).toBeNull()

    await signIn(page, fine)
    await inboxOf(page)
    // Her sent requests are one row of faces until she opens it.
    await expect(sent(page, 'Gerda Gefragt')).toHaveCount(0)
    await page.getByTestId('inbox.outgoing').click()
    await expect(page.getByTestId('inbox.outgoing')).toHaveAttribute('aria-expanded', 'true')
    await expect(sent(page, 'Gerda Gefragt')).toBeVisible()

    // "Behalten" leaves it as it was.
    await sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton').click()
    await expect(page.getByTestId('inbox.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
    await page.getByTestId('inbox.withdrawKeep').click()
    await expect(page.getByTestId('inbox.withdrawAsk')).toHaveCount(0)
    await expect(sent(page, 'Gerda Gefragt')).toBeVisible()

    await sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton').click()
    await page.getByTestId('inbox.withdrawConfirm').click()
    await expect(page.getByTestId('inbox.sent')).toHaveCount(0)
    await expect(page.getByTestId('inbox.empty')).toBeVisible()

    // The screen does not wait for the database; the database follows.
    await expect.poll(async () => (await inboxData(gerda)).incoming.length).toBe(0)
    await expect.poll(async () => (await inboxData(fine)).outgoing.length).toBe(0)
  })
})
