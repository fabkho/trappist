import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'

// The chat list in its one order (owner's round r10, „Chats nach neuester Nachricht sortieren,
// wie bei WhatsApp“): 390 × 844 in Papier and Blau into FRIENDS_SORT_SHOTS. Two pictures per
// theme: the list with an unread chat at the top, and the same list a moment later, when a
// message from the lowest chat moved that one up (the live move, no reload). A script, not a
// test: `E2E_PORT=3178 pnpm exec playwright test -c playwright.guide.config.ts friends-sort-shots`.
const OUT = process.env.FRIENDS_SORT_SHOTS || '/tmp/friends-sort-shots'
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

/** A complete member of the script's own. */
async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function say(from: Member, conversation: string, body: string) {
  const sent = await createChat(from.client).send(conversation, body, newClientId())
  if (sent.error !== null) throw new Error(`Fixture message failed: ${sent.error}`)
  return sent.data
}

for (const theme of ['papier', 'blau'] as const) {
  test(`the chat list by its latest message (${theme})`, async ({ browser }) => {
    test.setTimeout(180_000)
    // Ida's list, and three she talks to: Berit wrote first, Dora after her, Carla last — unread.
    const [ida, berit, carla, dora] = await Promise.all([
      member('Ida Sortiert'),
      member('Berit Gelesen'),
      member('Carla Ungelesen'),
      member('Dora Später'),
    ])
    const withBerit = await connectMembers(berit, ida)
    const withCarla = await connectMembers(carla, ida)
    const withDora = await connectMembers(dora, ida)

    await say(berit, withBerit, 'Das Buch war großartig, danke!')
    await say(dora, withDora, 'Ich habe noch zwei Karten übrig.')
    await say(carla, withCarla, 'Bringst du am Samstag den Wein mit?')
    // Berit's and Dora's lines are read, Carla's is not: one unread chat in the list, at the top.
    const idas = createChat(ida.client)
    for (const conversation of [withBerit, withDora]) {
      const read = await idas.markRead(conversation)
      if (read.error !== null) throw new Error(`Fixture read failed: ${read.error}`)
    }

    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })
    const rows = page.getByTestId('inbox.conversation')
    const top = () => rows.first()

    await page.goto('/friends')
    await expect(rows).toHaveCount(3)
    // Carla's unread message is the newest: her chat stands at the top of the one list, and she
    // carries her marker in it (the name in semibold, the dot at the end of the row).
    await expect(top()).toContainText('Carla Ungelesen')
    await expect(top().getByTestId('inbox.unreadBadge')).toBeVisible()
    // …and only hers: the two below it were read.
    await expect(page.getByTestId('inbox.unreadBadge')).toHaveCount(1)
    await page.waitForTimeout(400)
    await shot('1-ungelesen-oben')

    // Dora, the chat at the bottom, writes: the live event puts her chat at the top too — no
    // reload, the list only changes its order (calmly, over `standard`).
    await say(dora, withDora, 'Kommst du mit ins Konzert am Donnerstag?')
    await expect(top()).toContainText('Dora Später')
    await expect(top().getByTestId('inbox.unreadBadge')).toBeVisible()
    await expect(top().getByTestId('inbox.conversationPreview')).toHaveText('Kommst du mit ins Konzert am Donnerstag?')
    // Carla's row (now the second) keeps its own unread marker; Berit's, read, has none.
    await expect(page.getByTestId('inbox.unreadBadge')).toHaveCount(2)
    await expect(rows.nth(1)).toContainText('Carla Ungelesen')
    await expect(rows.nth(1).getByTestId('inbox.unreadBadge')).toBeVisible()
    await expect(rows.nth(2)).toContainText('Berit Gelesen')
    await page.waitForTimeout(600)
    await shot('2-nachricht-rutscht-nach-oben')

    await context.close()
  })
}
