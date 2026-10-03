import { randomUUID } from 'node:crypto'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createChat } from '../app/data/chat'
import { createConnections } from '../app/data/connections'
import { createInbox } from '../app/data/inbox'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'

/**
 * The Inbox on a phone (SPEC.md §4.4, #15): the empty state, requests both ways,
 * conversations by last activity with their unread counts, and the dot on the
 * tab. Members are fresh and complete, made through the data layer; only the
 * way in is driven through the screens. The seeded dev account is not used.
 *
 * With `INBOX_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.INBOX_SHOTS

async function shot(page: Page, name: string, settle = 600) {
  if (!SHOTS) return
  // Let the last crossfade and the settle finish: a screenshot is a still.
  await page.waitForTimeout(settle)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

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
  await expect(page).toHaveURL(/\/inbox$/)
}

const tile = (page: Page, name: string) => page.getByTestId('inbox.conversation').filter({ hasText: name })
const request = (page: Page, name: string) => page.getByTestId('inbox.request').filter({ hasText: name })
const sent = (page: Page, name: string) => page.getByTestId('inbox.sent').filter({ hasText: name })

/** Sends `text` in `conversationId` as `from`. */
async function say(from: Member, conversationId: string, text: string) {
  const sentMessage = await createChat(from.client).send(conversationId, text, randomUUID())
  if (sentMessage.error !== null) throw new Error(`Fixture message failed: ${sentMessage.error}`)
}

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

    await expect(page.getByTestId('shell.title')).toHaveText('Inbox')
    await expect(page.getByTestId('inbox.empty')).toBeVisible()
    await expect(page.getByTestId('inbox.empty')).toContainText('Noch keine Nachrichten')
    await expect(page.getByTestId('inbox.empty')).toContainText(
      'Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche hier.',
    )
    // Nothing to count yet: no tiles, no dot.
    await expect(page.getByTestId('inbox.summary')).toHaveCount(0)
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
    await shot(page, 'inbox-empty')

    await page.getByTestId('inbox.toMap').click()
    await expect(page).toHaveURL(/\/karte$/)
  })

  test('only requests, no chats: the tiles, the requests and a hint where the chats will be', async ({ page }) => {
    const nora = await member('Nora Neu')
    const ada = await member('Ada Anfrage')
    const bea = await member('Bea Bittet')
    const cleo = await member('Cleo Wartet')
    for (const asking of [ada, bea]) {
      const asked = await createConnections(asking.client).request(nora.id)
      expect(asked.error).toBeNull()
    }
    expect((await createConnections(nora.client).request(cleo.id)).error).toBeNull()

    await signIn(page, nora)
    await inboxOf(page)

    await expect(page.getByTestId('inbox.request')).toHaveCount(2)
    await expect(page.getByTestId('inbox.sent')).toHaveCount(1)
    await expect(sent(page, 'Cleo Wartet').getByTestId('inbox.sentButton')).toHaveText('Angefragt')
    await expect(page.getByTestId('inbox.requestCount')).toHaveText('2 Anfragen')
    await expect(page.getByTestId('inbox.requestFaces').getByRole('img')).toHaveCount(2)
    await expect(page.getByTestId('inbox.unreadCount')).toHaveText('0')
    await expect(page.getByTestId('inbox.noConversations')).toContainText('Noch keine Gespräche')
    // A waiting request is news.
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
    await shot(page, 'inbox-requests-only')
  })
})

test.describe('requests', () => {
  test('accepting moves the request to the conversations, and she can open the chat', async ({ page }) => {
    const bea = await member('Bea Annahme')
    const anna = await member('Anna Fragt')
    const asked = await createConnections(anna.client).request(bea.id)
    expect(asked.error).toBeNull()

    await signIn(page, bea)
    await inboxOf(page)
    await expect(request(page, 'Anna Fragt')).toBeVisible()
    await expect(page.getByTestId('inbox.requestCount')).toHaveText('1 Anfrage')
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
    await expect(page.getByTestId('inbox.noConversations')).toBeVisible()
    await shot(page, 'inbox-before-accept')

    // For the stills only: the transition at a tenth of its speed, so a frame can be caught in it.
    if (SHOTS) await page.addStyleTag({ content: ':root{--duration-standard:3000ms;--duration-exit:2000ms}' })
    await page.getByTestId('inbox.accept').click()
    await shot(page, 'inbox-accept-1', 250)
    await shot(page, 'inbox-accept-2', 700)
    await shot(page, 'inbox-accept-3', 1200)

    // Optimistic: the request is gone and the conversation is there at once; no wait for the database.
    await expect(page.getByTestId('inbox.request')).toHaveCount(0)
    await expect(tile(page, 'Anna Fragt')).toBeVisible()
    await expect(tile(page, 'Anna Fragt').getByTestId('inbox.conversationPreview')).toHaveText('Ihr seid jetzt verbunden.')

    // Then the real conversation takes its place, and it opens.
    const link = tile(page, 'Anna Fragt').getByTestId('inbox.conversationLink')
    await expect(link).toBeVisible()
    const conversation = (await inboxData(bea)).conversations[0]!.conversationId
    await expect(link).toHaveAttribute('href', `/inbox/${conversation}`)
    // Nothing is waiting any more, and the system line is not news.
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
    await expect(page.getByTestId('inbox.requestCount')).toHaveText('Keine Anfragen')
    await shot(page, 'inbox-accepted')

    // Anna sees the same conversation.
    expect((await inboxData(anna)).conversations.map((c) => c.conversationId)).toEqual([conversation])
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
    await page.reload()
    await expect(page.getByTestId('inbox.empty')).toBeVisible()

    // Eva is not told: her request is still pending as far as she can see.
    const { context, page: evas } = await otherDevice(browser, eva)
    try {
      await inboxOf(evas)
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
    await expect(sent(page, 'Gerda Gefragt')).toBeVisible()

    // "Behalten" leaves it as it was.
    await sent(page, 'Gerda Gefragt').getByTestId('inbox.sentButton').click()
    await expect(page.getByTestId('inbox.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
    await shot(page, 'inbox-withdraw-ask')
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

  test('her face and name open the sheet of the member', async ({ page }) => {
    const hanna = await member('Hanna Sieht')
    const ines = await member('Ines Fragt')
    expect((await createConnections(ines.client).request(hanna.id)).error).toBeNull()

    await signIn(page, hanna)
    await inboxOf(page)
    await request(page, 'Ines Fragt').getByTestId('inbox.requestMember').click()
    await expect(page).toHaveURL(new RegExp(`mitglied=${ines.id}`))
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    await expect(page.getByTestId('member.name')).toHaveText('Ines Fragt')
  })
})

test.describe('conversations', () => {
  // No polling any more: only the member's live channel can move the row and the dot.
  test('a message arriving while she looks at the inbox moves the row up and counts it, live', async ({ page }) => {
    const bea = await member('Bea Live')
    const anna = await member('Anna Früher')
    const cora = await member('Cora Später')
    const annasChat = await connectMembers(anna, bea)
    await connectMembers(cora, bea)
    await signIn(page, bea)
    await inboxOf(page)
    await expect(tile(page, 'Cora Später')).toBeVisible()

    await say(anna, annasChat, 'Bist du am Samstag da?')

    const first = page.getByTestId('inbox.conversation').first()
    await expect(first).toContainText('Anna Früher', { timeout: 10_000 })
    await expect(first).toContainText('Bist du am Samstag da?')
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
  })

  test('by last activity, with unread counts, a dot that follows them, and a tap that opens the chat', async ({ page }) => {
    const bea = await member('Bea Gespräch')
    const anna = await member('Anna Zuerst')
    const cora = await member('Cora Danach')
    const annasChat = await connectMembers(anna, bea)
    const corasChat = await connectMembers(cora, bea)

    await say(anna, annasChat, 'Hallo Bea')
    await say(anna, annasChat, 'Bist du auch dabei?')
    await say(cora, corasChat, 'Wie war dein Wochenende?')

    await signIn(page, bea)
    await inboxOf(page)

    // Cora wrote last; Anna wrote more.
    const rows = page.getByTestId('inbox.conversation')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('Cora Danach')
    await expect(rows.nth(1)).toContainText('Anna Zuerst')
    await expect(rows.nth(0).getByTestId('inbox.unreadBadge')).toHaveText('1')
    await expect(rows.nth(1).getByTestId('inbox.unreadBadge')).toHaveText('2')
    await expect(rows.nth(0).getByTestId('inbox.conversationPreview')).toHaveText('Wie war dein Wochenende?')
    await expect(rows.nth(1).getByTestId('inbox.conversationPreview')).toHaveText('Bist du auch dabei?')
    await expect(rows.nth(0).getByTestId('inbox.conversationTime')).toHaveText(/^\d\d:\d\d$/)
    await expect(page.getByTestId('inbox.unreadCount')).toHaveText('3')
    await expect(page.getByTestId('inbox.unreadLabel')).toHaveText('ungelesen')
    await expect(page.getByTestId('inbox.unreadFrom')).toContainText('von Cora, ')
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
    await shot(page, 'inbox-full')

    // Anna writes again: she moves up, with one more unread, when the inbox is read again.
    await say(anna, annasChat, 'Ich bringe Wein mit')
    await page.reload()
    await expect(rows.nth(0)).toContainText('Anna Zuerst')
    await expect(rows.nth(0).getByTestId('inbox.unreadBadge')).toHaveText('3')
    await expect(rows.nth(1)).toContainText('Cora Danach')

    // Her own message is prefixed, and moves that chat to the top.
    await say(bea, corasChat, 'Sehr schön')
    await page.reload()
    await expect(rows.nth(0)).toContainText('Cora Danach')
    await expect(rows.nth(0).getByTestId('inbox.conversationPreview')).toHaveText('Du: Sehr schön')

    // The dot follows the reading: one chat read, the other still unread → dot stays.
    expect((await createChat(bea.client).markRead(annasChat)).error).toBeNull()
    await page.getByTestId('tabs.karte').click()
    await expect(page).toHaveURL(/\/karte$/)
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
    // Both read → nothing unread → no dot, from any tab.
    expect((await createChat(bea.client).markRead(corasChat)).error).toBeNull()
    await page.getByTestId('tabs.profil').click()
    await page.getByTestId('tabs.karte').click()
    await expect(page).toHaveURL(/\/karte$/)
    await expect(page.getByTestId('tabs.inboxDot')).toHaveCount(0)
    await inboxOf(page)
    await expect(page.getByTestId('inbox.unreadBadge')).toHaveCount(0)
    await expect(page.getByTestId('inbox.unreadCount')).toHaveText('0')
    await expect(page.getByTestId('inbox.unreadLabel')).toHaveText('Alles gelesen')

    // A new message while she is elsewhere lights the dot again.
    await page.getByTestId('tabs.karte').click()
    await say(anna, annasChat, 'Bis bald')
    await page.getByTestId('tabs.profil').click()
    await expect(page.getByTestId('tabs.inboxDot')).toBeVisible()
  })

  test('a tap on the tile opens the chat, a tap on the face her sheet', async ({ page }) => {
    const bea = await member('Bea Tippt')
    const anna = await member('Anna Tippt')
    const chat = await connectMembers(anna, bea)

    await signIn(page, bea)
    await inboxOf(page)
    await expect(tile(page, 'Anna Tippt').getByTestId('inbox.conversationLink')).toBeVisible()

    await tile(page, 'Anna Tippt').getByTestId('inbox.conversationAvatar').click()
    await expect(page).toHaveURL(new RegExp(`/inbox\\?mitglied=${anna.id}`))
    await expect(page.getByTestId('member.name')).toHaveText('Anna Tippt')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)
    await expect(page).toHaveURL(/\/inbox$/)

    // Anywhere on the tile, not only on the name.
    const box = (await tile(page, 'Anna Tippt').getByTestId('inbox.conversationPreview').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page).toHaveURL(new RegExp(`/inbox/${chat}$`))
  })

  test('an accept in the member sheet shows up when the sheet closes', async ({ page }) => {
    const bea = await member('Bea Sheet')
    const anna = await member('Anna Sheet')
    expect((await createConnections(anna.client).request(bea.id)).error).toBeNull()

    await signIn(page, bea)
    await inboxOf(page)
    await request(page, 'Anna Sheet').getByTestId('inbox.requestMember').click()
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'incoming')
    await page.getByTestId('member.accept').click()
    await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'connected')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)

    await expect(page.getByTestId('inbox.request')).toHaveCount(0)
    await expect(tile(page, 'Anna Sheet')).toBeVisible()
  })
})
