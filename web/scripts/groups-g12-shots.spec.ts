import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { createBuddyReads } from '../app/data/buddyReads'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers, makeGroup } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { tinyJpeg } from '../tests/support/photo'

/**
 * The screenshots of buddy reads (docs/plans/groups.md, G12, mock g10–g14; written to docs/screenshots/groups-g12, git-ignored: never
 * committed), 390 × 844, both themes: the pill in the group chat (g10), the buddy read's screen as a reader ahead of her marker and as
 * an admin (g11), a chapter's thread with a veiled spoiler (g12), „Wie weit bist du?“ (g13), „Kapitel einteilen“ and „Neuer Buddy-Read“
 * (g14), the confirm in front of a veiled chapter, the group info's „Buddy-Reads“. A script, not a test; run from `web/` against a
 * stack of your own:
 *
 *   E2E_PORT=3108 pnpm exec playwright test -c playwright.shots.config.ts scripts/groups-g12-shots.spec.ts
 */
const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-g12', import.meta.url))
test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(DIR, `${name}.png`) })
}

test('buddy reads', async ({ browser }) => {
  test.setTimeout(240_000)
  mkdirSync(DIR, { recursive: true })
  const made: Member[] = []
  for (const n of ['Ida Beispiel', 'Berit Brandt', 'Clara Keller', 'Dora Winter']) {
    const m = await signUpMember(n)
    await completeMember(m)
    made.push(m)
  }
  const [ida, berit, clara, dora] = made as [Member, Member, Member, Member]
  for (const other of [berit, clara, dora]) await connectMembers(ida, other)
  const group = await makeGroup(ida, [berit, clara, dora], 'Lese-Runde')
  const reads = createBuddyReads(ida.client)
  const effi = (await reads.create(group, { title: 'Effi Briest', author: 'Theodor Fontane', cover: null, isbn: null }, newClientId())).data!
  await reads.setChapters(effi, { from: 'count', count: 22 })
  const emma = (await reads.create(group, { title: 'Emma', author: 'Jane Austen', cover: null, isbn: null }, newClientId())).data!
  await reads.setChapters(emma, { from: 'count', count: 3 })
  const chapters = (await reads.get(effi)).data!.chapters
  await createBuddyReads(ida.client).setMark(effi, 6)
  await createBuddyReads(berit.client).setMark(effi, 6)
  await createBuddyReads(clara.client).setMark(effi, 3)
  const seven = chapters[6]!
  const six = chapters[5]!
  const say = (who: Member, chapter: string, body: string, spoiler = false) => createChat(who.client).send(group, body, newClientId(), null, { chapterId: chapter, spoiler })
  await say(berit, six.id, 'Die Szene am Strand hat mich fertiggemacht.')
  await say(clara, six.id, 'Ich bin noch nicht so weit, aber ich freue mich schon!')
  await say(berit, six.id, 'Effis Blick am Ende, und was daraus wird.', true)
  const photo = await createChat(berit.client).uploadPhoto(group, tinyJpeg())
  await createChat(berit.client).sendMedia(group, { kind: 'image', path: photo.data!, width: 2, height: 2 }, newClientId(), null, { chapterId: six.id, spoiler: true })
  for (let i = 0; i < 9; i++) await say(clara, seven.id, `Kommentar ${i + 1} zu Kapitel 7`)

  for (const theme of ['blau', 'papier'] as const) {
    const open = async (who: Member, path: string, ready: string) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
      const page = await context.newPage()
      await signInWithSession(page, who)
      await page.addInitScript((value) => window.localStorage.setItem('bookretreats.theme', value), theme)
      await page.route('**/functions/v1/books**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], cover: null }) }))
      await page.goto(path)
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
      await page.waitForTimeout(1500)
      return { page, context }
    }
    const chat = '[data-testid="chat.screen"][data-status="ready"]'

    // g10: the pill under the top bar of the group chat (with two active reads, the count and the sheet).
    let { page, context } = await open(berit, `/friends/${group}`, '[data-testid="buddy.pill"]')
    await shot(page, `g10-pill-${theme}`)
    await page.getByTestId('buddy.pill').click()
    await expect(page.getByTestId('buddy.pillSheet')).toBeVisible()
    await shot(page, `g10-pill-sheet-${theme}`)
    await context.close()

    // g11: the buddy read, as Berit (marker 6, a face on chapter 3), a member without admins' entries.
    ;({ page, context } = await open(berit, `/friends/${group}/lesen/${effi}`, '[data-testid="buddy.chapters"]'))
    await shot(page, `g11-read-member-${theme}`)
    await page.locator('[data-testid="buddy.chapter.row"][data-veiled="true"]').first().click()
    await expect(page.getByTestId('buddy.peek')).toBeVisible()
    await shot(page, `g11-peek-${theme}`)
    await page.getByTestId('buddy.peek.cancel').click()
    await page.getByTestId('buddy.stand').click()
    await expect(page.getByTestId('buddy.markerSheet')).toBeVisible()
    await shot(page, `g13-marker-${theme}`)
    await context.close()

    // g11 as an admin: the ⋯, an undivided read (Emma's chapters are three), and the divide sheet.
    ;({ page, context } = await open(ida, `/friends/${group}/lesen/${effi}`, '[data-testid="buddy.chapters"]'))
    await shot(page, `g11-read-admin-${theme}`)
    await page.getByTestId('buddy.menu').click()
    await expect(page.getByTestId('buddy.menuSheet')).toBeVisible()
    await shot(page, `g11-menu-${theme}`)
    await page.getByTestId('buddy.menuEdit').click()
    await page.getByTestId('buddy.editDivide').click()
    await page.getByTestId('buddy.setupCount').fill('40')
    await shot(page, `g14-divide-${theme}`)
    await context.close()

    // g12: a chapter's thread: her own chapter, a spoiler veiled, a photo veiled.
    ;({ page, context } = await open(ida, `/friends/${group}/lesen/${effi}/6`, chat))
    await expect(page.getByTestId('chat.veil').first()).toBeVisible()
    await shot(page, `g12-thread-${theme}`)
    await context.close()

    // A thread ahead of her marker: opened through the confirm, with „Kapitel 7 gelesen“ at its foot.
    ;({ page, context } = await open(clara, `/friends/${group}/lesen/${effi}/6`, '[data-testid="buddy.veiled"]'))
    await shot(page, `g12-veiled-${theme}`)
    await page.getByTestId('buddy.veiledOpen').click()
    await expect(page.locator(chat)).toBeVisible()
    await shot(page, `g12-ahead-${theme}`)
    await context.close()

    // g14: „Neuer Buddy-Read“ from the group info, with the group's reads.
    ;({ page, context } = await open(ida, `/friends/${group}`, chat))
    await page.getByTestId('group.infoButton').click()
    await expect(page.getByTestId('group.buddy')).toBeVisible()
    await shot(page, `g11-info-${theme}`)
    await page.getByTestId('group.buddyNew').click()
    await expect(page.getByTestId('buddy.setup')).toBeVisible()
    await shot(page, `g14-new-${theme}`)
    await context.close()
  }
})
