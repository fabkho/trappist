import { expect, test, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * The chat's send queue with two tabs of one member (two pages of one browser
 * context share localStorage, as two tabs do). Each tab keeps its unsent
 * messages under a key of its own and takes over those of a tab that was
 * closed (`app/data/queueOwnership.ts`): offline in both, every message still
 * arrives, none twice.
 */

async function pair(): Promise<{ ida: Member; berit: Member; conversation: string }> {
  const [ida, berit] = await Promise.all([signUpMember('Ida Schreiberin'), signUpMember('Berit Leserin')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  return { ida, berit, conversation: await connectMembers(ida, berit) }
}

async function openChat(page: Page, conversation: string) {
  await page.goto(`/inbox/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
}

async function send(page: Page, text: string) {
  await page.getByTestId('chat.input').fill(text)
  await page.getByTestId('chat.send').click()
  await expect(page.getByTestId('chat.message').filter({ hasText: text })).toHaveAttribute(
    'data-delivery',
    'sending',
  )
}

async function rowsOf(conversation: string, senderId: string): Promise<string[]> {
  const rows = await sql<{ body: string }>(
    `select body from public.messages
      where conversation_id = $1 and sender_id = $2 and kind = 'text' order by created_at, body`,
    [conversation, senderId],
  )
  return rows.map((row) => row.body)
}

const queueKeys = (page: Page, memberId: string) =>
  page.evaluate(
    (id) =>
      Object.keys(window.localStorage).filter((key) => key.startsWith(`trappist.chatQueue.${id}`)),
    memberId,
  )

test('two tabs queue offline at the same time and every message arrives, once', async ({
  page,
  context,
}) => {
  const { ida, conversation } = await pair()
  await signInWithSession(page, ida)
  const second = await context.newPage()
  await signInWithSession(second, ida)
  await openChat(page, conversation)
  await openChat(second, conversation)

  await context.setOffline(true)
  await send(page, 'Tab eins, erste')
  await send(second, 'Tab zwei, erste')
  await send(page, 'Tab eins, zweite')
  await send(second, 'Tab zwei, zweite')

  // Two lines in storage, one per tab: neither has overwritten the other.
  const keys = await queueKeys(page, ida.id)
  expect(keys).toHaveLength(2)
  expect(new Set(keys).size).toBe(2)
  expect(await rowsOf(conversation, ida.id)).toEqual([])

  await context.setOffline(false)
  await expect
    .poll(async () => (await rowsOf(conversation, ida.id)).length, { timeout: 20_000 })
    .toBe(4)
  expect((await rowsOf(conversation, ida.id)).sort()).toEqual(
    ['Tab eins, erste', 'Tab eins, zweite', 'Tab zwei, erste', 'Tab zwei, zweite'].sort(),
  )
  await expect(page.getByTestId('chat.message').filter({ hasText: 'Tab eins, erste' })).toHaveAttribute(
    'data-delivery',
    'sent',
    { timeout: 15_000 },
  )
  await expect(second.getByTestId('chat.message').filter({ hasText: 'Tab zwei, zweite' })).toHaveAttribute(
    'data-delivery',
    'sent',
    { timeout: 15_000 },
  )
  // Nothing is left behind.
  await expect.poll(() => queueKeys(page, ida.id)).toEqual([])
})

test('a tab closed with a message still queued: the tab that is left sends it', async ({
  page,
  context,
}) => {
  const { ida, conversation } = await pair()
  await signInWithSession(page, ida)
  const closing = await context.newPage()
  await signInWithSession(closing, ida)
  await openChat(page, conversation)
  await openChat(closing, conversation)

  await context.setOffline(true)
  await send(closing, 'Gesendet kurz vor dem Schließen')
  await send(page, 'Im offenen Tab')
  expect(await queueKeys(page, ida.id)).toHaveLength(2)
  await closing.close()
  // Let the browser release the closed page's lock.
  await page.waitForTimeout(500)

  await context.setOffline(false)
  await expect
    .poll(() => rowsOf(conversation, ida.id), { timeout: 20_000 })
    .toHaveLength(2)
  expect((await rowsOf(conversation, ida.id)).sort()).toEqual(
    ['Gesendet kurz vor dem Schließen', 'Im offenen Tab'].sort(),
  )
  await expect.poll(() => queueKeys(page, ida.id)).toEqual([])
})
