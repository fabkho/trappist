import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { connectMembers, makeGroup } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'

/**
 * The screenshots of hand-made groups (docs/plans/groups.md, G4; written to docs/screenshots/groups-g4, git-ignored: never
 * committed), 390 × 844, both themes: „Neue Gruppe“ step 1 and 2, the info sheet as an admin and as a member, a member's
 * entries, rename, add, the remove question. A script, not a test; run from `web/` against a stack of your own:
 *
 *   E2E_PORT=3101 pnpm exec playwright test -c playwright.shots.config.ts scripts/groups-g4-shots.spec.ts
 */
const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-g4', import.meta.url))
test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(DIR, `${name}.png`) })
}

test('hand-made groups', async ({ browser }) => {
  mkdirSync(DIR, { recursive: true })
  const names = ['Ida Beispiel', 'Berit Brandt', 'Clara Keller', 'Dora Winter', 'Eva Lindner']
  const made: Member[] = []
  for (const n of names) {
    const m = await signUpMember(n)
    await completeMember(m)
    made.push(m)
  }
  const [i, b, c, d, e] = made as [Member, Member, Member, Member, Member]
  for (const other of [b, c, d, e]) await connectMembers(i, other)
  const group = await makeGroup(i, [b, c, d], 'Krimi-Runde')
  await i.client.rpc('set_group_admin', { p_conversation: group, p_member: b.id, p_admin: true })

  for (const theme of ['blau', 'papier'] as const) {
    const open = async (who: Member, path: string, ready: string) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
      const page = await context.newPage()
      await signInWithSession(page, who)
      await page.addInitScript((value) => window.localStorage.setItem('bookretreats.theme', value), theme)
      await page.goto(path)
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
      await page.waitForTimeout(2000)
      return { page, context }
    }

    // Friends and the two steps.
    let { page, context } = await open(i, '/friends', '[data-testid="inbox.newGroup"]')
    await shot(page, `new-friends-${theme}`)
    await page.getByTestId('inbox.newGroup').click()
    await expect(page.getByTestId('groupNew.picker')).toBeVisible()
    await shot(page, `new-step1-empty-${theme}`)
    await page.getByTestId(`groupNew.picker.option.${e.id}`).check()
    await page.getByTestId(`groupNew.picker.option.${c.id}`).check()
    await shot(page, `new-step1-${theme}`)
    await page.getByTestId('groupNew.action').click()
    await page.getByTestId('groupNew.title').fill('Sonntagsleser')
    await shot(page, `new-step2-${theme}`)
    await context.close()

    // The info sheet, as an admin.
    ;({ page, context } = await open(i, `/friends/${group}`, '[data-testid="chat.screen"][data-status="ready"]'))
    await page.getByTestId('group.infoButton').click()
    await expect(page.getByTestId('group.infoBody')).toBeVisible()
    await shot(page, `info-admin-${theme}`)
    await page.locator(`[data-testid="group.memberMenu"][data-member-id="${c.id}"]`).click()
    await shot(page, `info-menu-member-${theme}`)
    await page.getByTestId('group.menu.cancel').click()
    await page.locator(`[data-testid="group.memberMenu"][data-member-id="${b.id}"]`).click()
    await shot(page, `info-menu-admin-${theme}`)
    await page.getByTestId('group.remove').click()
    await shot(page, `info-remove-ask-${theme}`)
    await page.getByTestId('group.removeConfirm.cancel').click().catch(() => {})
    await context.close()

    ;({ page, context } = await open(i, `/friends/${group}`, '[data-testid="chat.screen"][data-status="ready"]'))
    await page.getByTestId('group.infoButton').click()
    await page.getByTestId('group.rename').click()
    await shot(page, `info-rename-${theme}`)
    await page.getByTestId('group.renameSheet.cancel').click()
    await page.getByTestId('group.add').click()
    await expect(page.getByTestId('group.addPicker')).toBeVisible()
    await page.getByTestId(`group.addPicker.option.${e.id}`).check()
    await shot(page, `info-add-${theme}`)
    await context.close()

    // As a member: no admin entries.
    ;({ page, context } = await open(d, `/friends/${group}`, '[data-testid="chat.screen"][data-status="ready"]'))
    await page.getByTestId('group.infoButton').click()
    await expect(page.getByTestId('group.infoBody')).toBeVisible()
    await shot(page, `info-member-${theme}`)
    await context.close()
  }
})
