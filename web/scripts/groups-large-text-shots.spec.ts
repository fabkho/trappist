import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { createBuddyReads } from '../app/data/buddyReads'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers, makeGroup } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'

/**
 * The list rows at the largest Dynamic Type / 200 % text (docs/plans/groups.md, Follow-ups): Friends' rows (a 1:1 and a group, both
 * with long names, unread, one muted) and the buddy read's chapter rows with long titles, in WebKit with the root font size at 100 %,
 * 150 % and 200 % (every size in the app is rem). A script, not a test, but it asserts what it photographs: no row's text runs
 * out of the row sideways, the time (or count) column does not overlap the name and the line beneath, and every tap target is 44 px.
 * Screenshots go to docs/screenshots/groups-large-text (git-ignored), `SHOTS_PHASE` (before | after) in the file name. From `web/`,
 * against a stack of your own:
 *
 *   E2E_PORT=3116 SHOTS_PHASE=before pnpm exec playwright test -c playwright.shots.config.ts scripts/groups-large-text-shots.spec.ts
 */
const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-large-text', import.meta.url))
const PHASE = process.env.SHOTS_PHASE || 'after'
test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

const SIZES = [100, 150, 200] as const

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(DIR, `${PHASE}-${name}.png`) })
}

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5

/** What must hold for one row: nothing sticks out sideways, the named parts do not overlap, the targets are 44 px. */
async function checkRow(row: ReturnType<Page['locator']>, parts: { name: string; side: string[]; targets: string[] }, label: string) {
  const box = (await row.boundingBox())!
  const boxes: Record<string, Box> = {}
  for (const sel of [parts.name, ...parts.side]) {
    const found = row.locator(sel).first()
    if (await found.count()) boxes[sel] = (await found.boundingBox())!
  }
  for (const [sel, b] of Object.entries(boxes)) {
    expect.soft(b.x + b.width, `${label}: ${sel} runs out of the row on the right`).toBeLessThanOrEqual(box.x + box.width + 0.5)
    expect.soft(b.x, `${label}: ${sel} runs out of the row on the left`).toBeGreaterThanOrEqual(box.x - 0.5)
  }
  const nameBox = boxes[parts.name]!
  for (const sel of parts.side) {
    if (boxes[sel]) expect.soft(overlap(nameBox, boxes[sel]!), `${label}: ${parts.name} overlaps ${sel}`).toBe(false)
  }
  for (const sel of parts.targets) {
    const t = row.locator(sel).first()
    if (!(await t.count())) continue
    const tb = (await t.boundingBox())!
    expect.soft(tb.height, `${label}: ${sel} is under 44 px tall`).toBeGreaterThanOrEqual(43.5)
    expect.soft(tb.width, `${label}: ${sel} is under 44 px wide`).toBeGreaterThanOrEqual(43.5)
  }
}

test('list rows at large text', async ({ browser }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  const tag = String(Date.now()).slice(-6)
  const ida = await signUpMember(`Ida Lange ${tag}`)
  await completeMember(ida)
  const longName = 'Maximiliane von Hohenlohe-Schilling'
  const berit = await signUpMember(longName)
  await completeMember(berit)
  const clara = await signUpMember('Clara Keller')
  await completeMember(clara)
  const dora = await signUpMember('Dora Winter')
  await completeMember(dora)
  const direct = await connectMembers(ida, berit)
  for (const other of [clara, dora]) await connectMembers(ida, other)
  const group = await makeGroup(ida, [berit, clara, dora], 'Die Dienstagabend-Lesegruppe für historische Romane')
  const quiet = await makeGroup(ida, [clara, dora], 'Krimi-Runde')
  await ida.client.rpc('set_group_mute', { p_conversation: quiet, p_until: 'infinity' })
  const say = (who: Member, conv: string, body: string) => createChat(who.client).send(conv, body, newClientId())
  await say(berit, direct, 'Hast du das neue Buch von Jenny Erpenbeck schon gelesen? Ich bin begeistert und muss unbedingt darüber reden!')
  await say(berit, direct, 'Und noch eine Nachricht, damit der Zähler zählt.')
  await say(clara, group, 'Kommt ihr am Donnerstag zum Treffen in die Buchhandlung am Markt?')
  await say(dora, group, 'Ich bringe den Kuchen mit, versprochen, und auch die Bücher für alle.')
  await say(clara, quiet, 'Wer hat den Täter erraten?')

  const reads = createBuddyReads(ida.client)
  const read = (await reads.create(group, { title: 'Die Wahlverwandtschaften', author: 'Johann Wolfgang von Goethe', cover: null, isbn: null }, newClientId())).data!
  await reads.setChapters(read, { from: 'count', count: 6 })
  const chapters = (await reads.get(read)).data!.chapters
  const titles = ['Prolog: Wie alles begann, lange bevor jemand davon wusste', 'Zwischenspiel mit einem sehr langen Namen für den Test', 'Epilog']
  for (const [i, title] of titles.entries()) await ida.client.rpc('rename_buddy_chapter', { p_chapter: chapters[i]!.id, p_title: title })
  await createBuddyReads(ida.client).setMark(read, 4)
  for (const who of [berit, clara, dora]) await createBuddyReads(who.client).setMark(read, 3)
  await createChat(berit.client).send(group, 'Zum ersten Kapitel', newClientId(), null, { chapterId: chapters[0]!.id, spoiler: false })
  for (let i = 0; i < 12; i++) await createChat(clara.client).send(group, `Kommentar ${i}`, newClientId(), null, { chapterId: chapters[1]!.id, spoiler: false })

  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await signInWithSession(page, ida)
    await page.addInitScript((pct) => {
      window.localStorage.setItem('bookretreats.theme', 'papier')
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = `html { font-size: ${pct}% !important; }`
        document.head.append(style)
      })
    }, size)
    await page.route('**/functions/v1/books**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], cover: null }) }))

    await page.goto('/friends')
    await expect(page.getByTestId('inbox.conversation').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(1200)
    await shot(page, `friends-${size}`)
    const rows = page.getByTestId('inbox.conversation')
    for (let i = 0; i < (await rows.count()); i++) {
      const row = rows.nth(i)
      const kind = (await row.getAttribute('data-kind')) ?? 'direct'
      await checkRow(row, { name: '[data-testid="inbox.conversationLink"], [data-testid="inbox.conversationName"]', side: ['[data-testid="inbox.conversationTime"]'], targets: ['[data-testid="inbox.conversationAvatar"]'] }, `Friends ${kind} row ${i} at ${size} %`)
    }

    await page.goto(`/friends/${group}/lesen/${read}`)
    await expect(page.getByTestId('buddy.chapters')).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(1200)
    await shot(page, `buddy-${size}`)
    const chapterRows = page.getByTestId('buddy.chapter.row')
    for (let i = 0; i < (await chapterRows.count()); i++) {
      await checkRow(chapterRows.nth(i), { name: '[data-testid="buddy.chapter.title"]', side: ['[data-testid="buddy.chapter.count"]'], targets: [] }, `chapter row ${i} at ${size} %`)
      expect.soft((await chapterRows.nth(i).boundingBox())!.height, `chapter row ${i} at ${size} %: under 44 px`).toBeGreaterThanOrEqual(43.5)
    }
    // The faces are decoration: from about 130 % text the row makes room for the title (base v0.10.2).
    if (size >= 150) {
      expect.soft(await page.locator('[data-testid="buddy.chapter.row"] .faces-box:visible').count(), `chapter faces still drawn at ${size} %`).toBe(0)
    }
    await context.close()
  }
})
