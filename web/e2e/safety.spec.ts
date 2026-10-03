import { randomUUID } from 'node:crypto'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { createSafety } from '../app/data/safety'

/**
 * Blocking and reporting in the app (#19, #20): the "⋯" of the profile sheet
 * and of the chat, the question before a block, the report sheet with its
 * thank-you and "Auch blockieren?", and the list of blocked members with
 * "Freigeben". Members are fresh and connected through the data layer (never
 * the seeded dev account); each context starts with the session the fixture
 * signed in with. A block is silent: the blocked member's pages are checked for
 * any hint.
 *
 * With `SAFETY_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.SAFETY_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  // Let the sheet's rise and any crossfade finish: a screenshot is a still.
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** A name nobody else has, so the map and the inbox can be searched by it. */
function uniqueName(first: string): string {
  const letters = randomUUID().replace(/[^a-f]/g, '').slice(0, 7)
  return `${first} ${letters.charAt(0).toUpperCase()}${letters.slice(1) || 'abc'}`
}

type Pair = { ida: Member; berit: Member; conversation: string }

/** Two complete members, connected, and their conversation. */
async function pair(): Promise<Pair> {
  const [ida, berit] = await Promise.all([signUpMember(uniqueName('Ida')), signUpMember(uniqueName('Berit'))])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  return { ida, berit, conversation }
}

/** A complete member on her own. */
async function loner(): Promise<Member> {
  const m = await signUpMember(uniqueName('Greta'))
  await completeMember(m)
  return m
}

/** Hands the fixture's session to the page before the app starts (see `chat.spec.ts`). */
async function signInWithSession(page: Page, member: Member) {
  const { data } = await member.client.auth.getSession()
  if (!data.session) throw new Error('Fixture member has no session')
  member.client.auth.stopAutoRefresh()
  const key = (member.client.auth as unknown as { storageKey: string }).storageKey
  await page.addInitScript(
    ([storageKey, session]) => {
      if (!window.localStorage.getItem(storageKey)) window.localStorage.setItem(storageKey, session)
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = '#nuxt-devtools-container { display: none !important; }'
        document.head.append(style)
      })
    },
    [key, JSON.stringify(data.session)] as const,
  )
}

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

/** OpenFreeMap answered locally: a TileJSON whose tiles are all empty land. */
async function stubTiles(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/planet') {
      await route.fulfill({
        json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/stub/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 },
        headers: { 'access-control-allow-origin': '*' },
      })
      return
    }
    await route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf', headers: { 'access-control-allow-origin': '*' } })
  })
}

/** Opens the map and returns the ids `map_members` answered with. */
async function mapIds(page: Page): Promise<string[]> {
  const answer = page.waitForResponse((r) => r.url().includes('/rest/v1/rpc/map_members') && r.ok())
  await page.goto('/karte')
  const rows = (await (await answer).json()) as Array<{ id?: string; member_id?: string }>
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
  return rows.map((r) => (r.id ?? r.member_id)!)
}

/** A face (or a cluster of faces) on the map that names `name`. */
const onMap = (page: Page, name: string) =>
  page.locator(`[data-testid="karte.marker"][aria-label*="${name}"], [data-testid="karte.cluster"][aria-label*="${name}"]`)

const tile = (page: Page, name: string) => page.getByTestId('inbox.conversation').filter({ hasText: name })

async function openInbox(page: Page) {
  await page.goto('/inbox')
  await expect(page.getByTestId('tabs.bar')).toBeVisible()
}

async function openSheet(page: Page, memberId: string, name: string) {
  await page.goto(`/inbox?mitglied=${memberId}`)
  await expect(page.getByTestId('member.sheet')).toBeVisible()
  await expect(page.getByTestId('member.name')).toHaveText(name)
}

async function openChat(page: Page, conversation: string, name: string) {
  await page.goto(`/inbox/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

async function blockCount(blocker: Member): Promise<number> {
  const [row] = await sql<{ n: string }>('select count(*) as n from public.blocks where blocker_id = $1', [blocker.id])
  return Number(row!.n)
}

async function reportsBy(reporter: Member) {
  return sql<{ reported_id: string; reason: string; note: string | null; conversation_id: string | null }>(
    'select reported_id, reason, note, conversation_id from public.reports where reporter_id = $1 order by created_at',
    [reporter.id],
  )
}

// ------------------------------------------------------------ block (sheet)

test.describe('blocking from the profile sheet', () => {
  test('the menu, the question, then she is gone for both; nothing tells the other one; unblocking brings it back', async ({ page, browser }) => {
    const { ida, berit, conversation } = await pair()
    await stubTiles(page)
    await signInWithSession(page, ida)
    const other = await contextFor(browser, berit)
    await stubTiles(other.page)
    try {
      // Berit has the chat open while Ida blocks her.
      await openChat(other.page, conversation, ida.name)

      await openInbox(page)
      await expect(tile(page, berit.name)).toHaveCount(1)
      await openSheet(page, berit.id, berit.name)

      // The ⋯ opens the action sheet: one line, Blockieren and Melden, Abbrechen.
      await expect(page.getByTestId('member.menu')).toHaveAccessibleName(/^Mehr zu Berit$/)
      await page.getByTestId('member.menu').click()
      await expect(page.getByTestId('safety.sheet')).toBeVisible()
      await expect(page.getByTestId('safety.explain')).toContainText('verschwindet ihr füreinander von der Karte, und euer Chat endet')
      await expect(page.getByTestId('safety.block')).toHaveText('Blockieren')
      await expect(page.getByTestId('safety.report')).toHaveText('Melden')
      await expect(page.getByTestId('safety.cancel')).toHaveText('Abbrechen')
      await shot(page, '01-menu')

      // Abbrechen: nothing happened.
      await page.getByTestId('safety.cancel').click()
      await expect(page.getByTestId('safety.sheet')).toBeHidden()
      await expect(page.getByTestId('member.sheet')).toBeVisible()
      expect(await blockCount(ida)).toBe(0)

      // The question: never one tap.
      await page.getByTestId('member.menu').click()
      await page.getByTestId('safety.block').click()
      await expect(page.getByTestId('safety.confirm')).toBeVisible()
      await expect(page.getByTestId('safety.confirmText')).toContainText('Wenn du Berit blockierst, verschwindet ihr füreinander von der Karte, und euer Chat endet. Berit erfährt es nicht.')
      expect(await blockCount(ida)).toBe(0)
      await shot(page, '02-confirm')
      await page.getByTestId('safety.confirmCancel').click()
      await expect(page.getByTestId('safety.sheet')).toBeHidden()
      expect(await blockCount(ida)).toBe(0)

      // Confirmed: the sheet closes and she is off the inbox at once.
      await page.getByTestId('member.menu').click()
      await page.getByTestId('safety.block').click()
      await page.getByTestId('safety.confirmBlock').click()
      await expect(page.getByTestId('member.sheet')).toBeHidden()
      await expect(page).not.toHaveURL(/mitglied=/)
      await expect(page.getByTestId('safety.sheet')).toBeHidden()
      await expect(tile(page, berit.name)).toHaveCount(0)
      await expect.poll(() => blockCount(ida)).toBe(1)
      await shot(page, '03-blocked-inbox')

      // Berit still has the chat open and writes: refused with the sentence for any chat that is gone.
      await other.page.getByTestId('chat.input').fill('Hast du meine Nachricht gesehen?')
      await other.page.getByTestId('chat.send').click()
      const unsent = other.page.getByTestId('chat.message').filter({ hasText: 'Hast du meine Nachricht gesehen?' })
      await expect(unsent).toHaveAttribute('data-delivery', 'failed', { timeout: 10_000 })
      await expect(unsent.getByTestId('chat.failed')).toContainText('Dieses Gespräch ist gerade nicht verfügbar.')
      await expect(other.page.locator('body')).not.toContainText(/blockier|gesperrt|gemeldet/i)
      await shot(other.page, '04a-send-refused')

      // Gone from Ida's map, and from Berit's — each for the other.
      expect(await mapIds(page)).not.toContain(berit.id)
      await expect(onMap(page, berit.name)).toHaveCount(0)
      expect(await mapIds(other.page)).not.toContain(ida.id)
      await expect(onMap(other.page, ida.name)).toHaveCount(0)

      // Berit: the conversation is gone, her profile of Ida reads like a member who left,
      // and nothing anywhere speaks of a block.
      await openInbox(other.page)
      await expect(tile(other.page, ida.name)).toHaveCount(0)
      await other.page.goto(`/inbox?mitglied=${ida.id}`)
      await expect(other.page.getByTestId('member.unavailable')).toBeVisible()
      await expect(other.page.locator('body')).not.toContainText(/blockier|gesperrt|gemeldet/i)
      await shot(other.page, '04-blocked-side-sees-nothing')

      // A send in the chat Berit still had open is refused with the neutral sentence.
      await other.page.goto(`/inbox/${conversation}`)
      await expect(other.page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'unavailable')
      await expect(other.page.getByTestId('chat.unavailable')).toContainText('Dieses Gespräch ist gerade nicht verfügbar.')
      await expect(other.page.locator('body')).not.toContainText(/blockier|gesperrt|gemeldet/i)

      // The list: Berit with "Freigeben" and a question.
      await page.goto('/profil/einstellungen/blockiert')
      await expect(page.getByTestId('blocked.screen')).toHaveAttribute('data-status', 'ready')
      await expect(page.getByTestId('blocked.item')).toHaveCount(1)
      await expect(page.getByTestId('blocked.name')).toHaveText(berit.name)
      await page.getByTestId('blocked.unblock').click()
      await expect(page.getByTestId('blocked.ask')).toContainText('Berit freigeben?')
      await shot(page, '05-list-confirm')
      await page.getByTestId('blocked.keep').click()
      await expect(page.getByTestId('blocked.ask')).toHaveCount(0)
      expect(await blockCount(ida)).toBe(1)
      await page.getByTestId('blocked.unblock').click()
      await page.getByTestId('blocked.confirm').click()
      await expect(page.getByTestId('blocked.empty')).toBeVisible()
      await expect.poll(() => blockCount(ida)).toBe(0)
      await shot(page, '06-list-empty')

      // Back again, with the history, for both.
      await openInbox(page)
      await expect(tile(page, berit.name)).toHaveCount(1)
      await openInbox(other.page)
      await expect(tile(other.page, ida.name)).toHaveCount(1)
      expect(await mapIds(page)).toContain(berit.id)
      expect(await mapIds(other.page)).toContain(ida.id)
      await openChat(other.page, conversation, ida.name)
      await other.page.getByTestId('chat.input').fill('Schön, dass es wieder geht')
      await other.page.getByTestId('chat.send').click()
      await expect(other.page.getByTestId('chat.message').filter({ hasText: 'Schön, dass es wieder geht' })).toHaveAttribute('data-delivery', 'sent')
    } finally {
      await other.context.close()
    }
  })

  test('she is gone at once, before the database answers; a refusal brings her back with its sentence', async ({ page }) => {
    const { ida, berit } = await pair()
    await signInWithSession(page, ida)

    // Slow: the sheet is closed and the tile gone while the call is still on its way.
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    let refuse = false
    await page.route('**/rest/v1/rpc/block_member', async (route) => {
      await held
      if (refuse) await route.fulfill({ status: 400, json: { code: 'P0001', message: 'block_member_unavailable' } })
      else await route.continue()
    })

    await openInbox(page)
    await openSheet(page, berit.id, berit.name)
    await page.getByTestId('member.menu').click()
    await page.getByTestId('safety.block').click()
    await page.getByTestId('safety.confirmBlock').click()
    await expect(page.getByTestId('member.sheet')).toBeHidden()
    await expect(tile(page, berit.name)).toHaveCount(0)
    expect(await blockCount(ida)).toBe(0)

    // Refused: she is back, the sheet is open again with the question and the sentence.
    refuse = true
    release()
    await expect(page.getByTestId('safety.confirm')).toBeVisible()
    await expect(page.getByTestId('safety.error')).toHaveText('Dieses Mitglied gibt es nicht mehr.')
    await expect(tile(page, berit.name)).toHaveCount(1)
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    expect(await blockCount(ida)).toBe(0)
  })
})

// ------------------------------------------------------------- block (chat)

test.describe('from the chat', () => {
  test('block: the question, then the chat ends in the inbox', async ({ page }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, berit.name)
    await page.getByTestId('chat.menu').click()
    await expect(page.getByTestId('safety.sheet')).toBeVisible()
    await shot(page, '07-chat-menu')
    await page.getByTestId('safety.block').click()
    await page.getByTestId('safety.confirmBlock').click()
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(tile(page, berit.name)).toHaveCount(0)
    await expect.poll(() => blockCount(ida)).toBe(1)
  })

  test('report: the conversation goes along, then "Auch blockieren?" leaves the chat', async ({ page }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, berit.name)
    await page.getByTestId('chat.menu').click()
    await page.getByTestId('safety.report').click()
    await expect(page.getByTestId('safety.reportSheet')).toBeVisible()
    await page.getByTestId('safety.reason.spam').click()
    await page.getByTestId('safety.note').fill('Schickt mir ständig Links.')
    await page.getByTestId('safety.submit').click()
    await expect(page.getByTestId('safety.thanks')).toBeVisible()

    const [row] = await reportsBy(ida)
    expect(row).toMatchObject({ reported_id: berit.id, reason: 'spam', note: 'Schickt mir ständig Links.', conversation_id: conversation })

    await page.getByTestId('safety.offerBlock').click()
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(tile(page, berit.name)).toHaveCount(0)
    await expect.poll(() => blockCount(ida)).toBe(1)
  })

  test('a profile sheet opened over the chat reports with that conversation, and blocking leaves the chat', async ({ page }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, berit.name)
    await page.getByTestId('chat.profile').click()
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    await page.getByTestId('member.menu').click()
    await page.getByTestId('safety.report').click()
    await page.getByTestId('safety.reason.unangemessen').click()
    await page.getByTestId('safety.submit').click()
    await expect(page.getByTestId('safety.thanks')).toBeVisible()
    const [row] = await reportsBy(ida)
    expect(row?.conversation_id).toBe(conversation)
    await page.getByTestId('safety.offerBlock').click()
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(page.getByTestId('member.sheet')).toBeHidden()
  })
})

// ------------------------------------------------------------------ report

test.describe('reporting', () => {
  test('a reason is needed; the note counts; the thank-you offers a block, which she can leave', async ({ page }) => {
    const { ida, berit } = await pair()
    await signInWithSession(page, ida)
    await openInbox(page)
    await openSheet(page, berit.id, berit.name)
    await page.getByTestId('member.menu').click()
    await page.getByTestId('safety.report').click()
    await expect(page.getByTestId('safety.reportSheet')).toBeVisible()
    await expect(page.getByTestId('safety.reportSheet')).toContainText('Deine Meldung sieht nur die Organisatorin. Berit erfährt nichts davon.')
    for (const [key, label] of [
      ['belaestigung', 'Belästigung'],
      ['spam', 'Spam oder Werbung'],
      ['unangemessen', 'Unangemessene Inhalte'],
      ['fake', 'Falsches Profil'],
      ['sonstiges', 'Etwas anderes'],
    ] as const) {
      await expect(page.getByTestId(`safety.reason.${key}`)).toHaveText(label)
    }
    await shot(page, '08-report')

    // Without a reason: the sentence, nothing sent.
    await page.getByTestId('safety.submit').click()
    await expect(page.getByTestId('safety.reasonError')).toHaveText('Bitte wähle einen Grund aus.')
    expect((await reportsBy(ida)).length).toBe(0)

    // One reason at a time; the counter follows the note and stops at 1000.
    await page.getByTestId('safety.reason.fake').click()
    await expect(page.getByTestId('safety.reasonError')).toHaveCount(0)
    await page.getByTestId('safety.reason.belaestigung').click()
    await expect(page.getByTestId('safety.reason.belaestigung')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('safety.reason.fake')).toHaveAttribute('aria-checked', 'false')
    await expect(page.getByTestId('safety.noteCount')).toHaveText('0 / 1000')
    await page.getByTestId('safety.note').fill('abc')
    await expect(page.getByTestId('safety.noteCount')).toHaveText('3 / 1000')
    await page.getByTestId('safety.note').fill('x'.repeat(1005))
    await expect(page.getByTestId('safety.noteCount')).toHaveText('1000 / 1000')
    await page.getByTestId('safety.note').fill('Sie hat mich bedrängt.')
    await shot(page, '09-report-filled')

    await page.getByTestId('safety.submit').click()
    await expect(page.getByTestId('safety.thanks')).toBeVisible()
    await expect(page.getByTestId('safety.thanks')).toContainText('Danke, dass du es uns sagst.')
    await expect(page.getByTestId('safety.thanks')).toContainText('Auch blockieren?')
    await expect(page.getByTestId('safety.offerText')).toContainText('Berit erfährt es nicht.')
    await shot(page, '10-thanks')
    const [row] = await reportsBy(ida)
    expect(row).toMatchObject({ reported_id: berit.id, reason: 'belaestigung', note: 'Sie hat mich bedrängt.', conversation_id: null })

    // "Nicht jetzt": reported, not blocked, still connected.
    await page.getByTestId('safety.later').click()
    await expect(page.getByTestId('safety.reportSheet')).toBeHidden()
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    expect(await blockCount(ida)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member.sheet')).toBeHidden()
    await expect(tile(page, berit.name)).toHaveCount(1)
  })

  test('"Blockieren" in the thank-you blocks her', async ({ page }) => {
    const { ida, berit } = await pair()
    await signInWithSession(page, ida)
    await openInbox(page)
    await openSheet(page, berit.id, berit.name)
    await page.getByTestId('member.menu').click()
    await page.getByTestId('safety.report').click()
    await page.getByTestId('safety.reason.sonstiges').click()
    await page.getByTestId('safety.submit').click()
    await page.getByTestId('safety.offerBlock').click()
    await expect(page.getByTestId('member.sheet')).toBeHidden()
    await expect(tile(page, berit.name)).toHaveCount(0)
    await expect.poll(() => blockCount(ida)).toBe(1)
    const [row] = await reportsBy(ida)
    expect(row?.note).toBeNull()
  })

  test('a refused report keeps the sheet and says why', async ({ page }) => {
    const { ida, berit } = await pair()
    await signInWithSession(page, ida)
    await openInbox(page)
    await openSheet(page, berit.id, berit.name)
    await page.route('**/rest/v1/rpc/report_member', (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'report_rate_limited' } }),
    )
    await page.getByTestId('member.menu').click()
    await page.getByTestId('safety.report').click()
    await page.getByTestId('safety.reason.spam').click()
    await page.getByTestId('safety.submit').click()
    await expect(page.getByTestId('safety.error')).toContainText('Du hast in den letzten 24 Stunden schon 5 Meldungen geschickt.')
    await expect(page.getByTestId('safety.thanks')).toHaveCount(0)
    await expect(page.getByTestId('safety.note')).toBeVisible()
  })
})

// ------------------------------------------------------------------ the list

test.describe('the list of blocked members', () => {
  test('empty state for somebody who blocked nobody', async ({ page }) => {
    const greta = await loner()
    await signInWithSession(page, greta)
    await page.goto('/profil/einstellungen/blockiert')
    await expect(page.getByTestId('blocked.empty')).toBeVisible()
    await expect(page.getByTestId('blocked.empty')).toContainText('Niemand blockiert')
    await expect(page.getByTestId('shell.title')).toHaveText('Blockierte Mitglieder')
    await page.getByTestId('shell.back').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  })

  test('faces and names, newest first; "Freigeben" asks first', async ({ page }) => {
    const { ida, berit } = await pair()
    const clara = await loner()
    await createSafety(ida.client).block(berit.id)
    await createSafety(ida.client).block(clara.id)
    await signInWithSession(page, ida)
    await page.goto('/profil/einstellungen/blockiert')
    await expect(page.getByTestId('blocked.item')).toHaveCount(2)
    await expect(page.getByTestId('blocked.name')).toHaveText([clara.name, berit.name])
    await expect(page.getByTestId('blocked.item').first().getByRole('img')).toBeVisible()
    await expect(page.getByTestId('blocked.unblock').first()).toHaveAccessibleName(`${clara.name} freigeben`)
    await shot(page, '11-list')

    await page.getByTestId('blocked.unblock').nth(1).click()
    await expect(page.getByTestId('blocked.ask')).toHaveCount(1)
    await page.getByTestId('blocked.confirm').click()
    await expect(page.getByTestId('blocked.item')).toHaveCount(1)
    await expect(page.getByTestId('blocked.name')).toHaveText(clara.name)
    await expect.poll(() => blockCount(ida)).toBe(1)
  })

  test('a refused "Freigeben" puts her back with the sentence', async ({ page }) => {
    const { ida, berit } = await pair()
    await createSafety(ida.client).block(berit.id)
    await signInWithSession(page, ida)
    await page.route('**/rest/v1/rpc/unblock_member', (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'something broke' } }),
    )
    await page.goto('/profil/einstellungen/blockiert')
    await page.getByTestId('blocked.unblock').click()
    await page.getByTestId('blocked.confirm').click()
    await expect(page.getByTestId('blocked.error')).toBeVisible()
    await expect(page.getByTestId('blocked.item')).toHaveCount(1)
    expect(await blockCount(ida)).toBe(1)
  })
})
