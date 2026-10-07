import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { createSafety } from '../app/data/safety'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * Blocking and reporting in the app (#19, #20): the "⋯" of the chat, the question
 * before a block, the report with its thank-you and "Auch blockieren?", and the list
 * of blocked members with "Freigeben". Members are fresh and connected through the
 * data layer (never the seeded dev account); each page starts signed in. Three
 * journeys; the optimistic block and its refusal, a report's missing reason and
 * the other refusals are rules (tests/safety-store.test.ts, tests/safety.test.ts).
 */

/** A name nobody else has, so the inbox can be searched by it. */
function uniqueName(first: string): string {
  const letters = randomUUID().replace(/[^a-f]/g, '').slice(0, 7)
  return `${first} ${letters.charAt(0).toUpperCase()}${letters.slice(1) || 'abc'}`
}

/** Two complete members, connected, and their conversation. */
async function pair(): Promise<{ ida: Member; berit: Member; conversation: string }> {
  const [ida, berit] = await Promise.all([signUpMember(uniqueName('Ida')), signUpMember(uniqueName('Berit'))])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  return { ida, berit, conversation }
}

const tile = (page: Page, name: string) => page.getByTestId('inbox.conversation').filter({ hasText: name })

async function openChat(page: Page, conversation: string, name: string) {
  await page.goto(`/friends/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

async function blockCount(blocker: Member): Promise<number> {
  const [row] = await sql<{ n: string }>('select count(*) as n from public.blocks where blocker_id = $1', [blocker.id])
  return Number(row!.n)
}

test('block from the chat: the question, then the chat ends in the inbox', async ({ page }) => {
  const { ida, berit, conversation } = await pair()
  await signInWithSession(page, ida)
  await openChat(page, conversation, berit.name)
  await page.getByTestId('chat.menu').click()
  await expect(page.getByTestId('safety.sheet')).toBeVisible()
  await page.getByTestId('safety.block').click()
  await page.getByTestId('safety.confirm.confirm').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(tile(page, berit.name)).toHaveCount(0)
  await expect.poll(() => blockCount(ida)).toBe(1)
})

test('report from the chat: the conversation goes along, then "Auch blockieren?" leaves the chat', async ({ page }) => {
  const { ida, berit, conversation } = await pair()
  await signInWithSession(page, ida)
  await openChat(page, conversation, berit.name)
  await page.getByTestId('chat.menu').click()
  await page.getByTestId('safety.report').click()
  await expect(page.getByTestId('safety.reportSheet')).toBeVisible()
  await page.getByTestId('safety.reason.spam').click()
  await page.getByTestId('safety.note').fill('Schickt mir ständig Links.')
  await page.getByTestId('safety.reportSheet.action').click()
  await expect(page.getByTestId('safety.thanks')).toBeVisible()

  const [row] = await sql<{ reported_id: string; reason: string; note: string | null; conversation_id: string | null }>(
    'select reported_id, reason, note, conversation_id from public.reports where reporter_id = $1',
    [ida.id],
  )
  expect(row).toMatchObject({ reported_id: berit.id, reason: 'spam', note: 'Schickt mir ständig Links.', conversation_id: conversation })

  await page.getByTestId('safety.offerBlock').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(tile(page, berit.name)).toHaveCount(0)
  await expect.poll(() => blockCount(ida)).toBe(1)
})

test('the list of blocked members: "Freigeben" asks first, then she is free again', async ({ page }) => {
  const { ida, berit } = await pair()
  const clara = await signUpMember(uniqueName('Greta'))
  await completeMember(clara)
  await createSafety(ida.client).block(berit.id)
  await createSafety(ida.client).block(clara.id)
  await signInWithSession(page, ida)
  await page.goto('/profil/einstellungen/blockiert')
  await expect(page.getByTestId('blocked.item')).toHaveCount(2)
  await expect(page.getByTestId('blocked.name')).toHaveText([clara.name, berit.name])

  await page.getByTestId('blocked.unblock').nth(1).click()
  await expect(page.getByTestId('blocked.dialog.text')).toHaveCount(1)
  await page.getByTestId('blocked.dialog.confirm').click()
  await expect(page.getByTestId('blocked.item')).toHaveCount(1)
  await expect(page.getByTestId('blocked.name')).toHaveText(clara.name)
  await expect.poll(() => blockCount(ida)).toBe(1)
})
