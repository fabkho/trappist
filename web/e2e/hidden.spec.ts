import { expect, test, type Browser, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { unfoldAroundMe } from './support/karte'
import { signInWithSession } from './support/session'

/**
 * An admin hides her profile from members (SPEC.md §4.5, docs/parity.md
 * Einstellungen "Sichtbarkeit"): the switch "Für Mitglieder sichtbar" in the
 * settings, for admins only. Off, a member no longer finds her on the map and
 * her sheet does not open; her own profile says "Für Mitglieder ausgeblendet";
 * back on, everything is as before. With members of the flow's own, the admin
 * made one server-side (README), so the seed stays as it is. One journey; a refused
 * switch is the settings store's rule (tests/settings-store.test.ts), and a member
 * being unable to hide herself the database's (tests/hidden.test.ts).
 */

async function openSettings(page: Page) {
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
}

async function hiddenOf(member: Member): Promise<boolean> {
  const [row] = await sql<{ hidden: boolean }>('select hidden from public.accounts where id = $1', [member.id])
  return row.hidden
}

async function pageFor(browser: Browser, member: Member): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return page
}

/** On the member's map, filtered to the admin's own weekend (nobody else's but the host's). */
async function mapOnWeekend(page: Page, weekendId: string) {
  await page.goto('/karte')
  await expect(page.getByTestId('karte.canvas')).toBeVisible()
  await page.locator(`[data-testid="karte.filter"][data-weekend-id="${weekendId}"]`).click()
}

test('an admin hides his profile: members no longer find him; shown again, they do', async ({ page, browser }) => {
  const fabi = await signUpMember('Fabi Verborgen')
  const mia = await signUpMember('Mia Sucherin')
  const fabiProfile = await completeMember(fabi)
  await completeMember(mia)
  // Made an admin server-side, as the README does it.
  await sql(`update public.accounts set role = 'admin' where id = $1`, [fabi.id])

  // He hides himself in Einstellungen; it stays across a reload and his profile says so.
  await signInWithSession(page, fabi)
  await openSettings(page)
  const visible = page.getByTestId('settings.visible')
  await expect(visible).toHaveAttribute('aria-checked', 'true')
  await visible.click()
  await expect(visible).toHaveAttribute('aria-checked', 'false')
  await expect.poll(() => hiddenOf(fabi)).toBe(true)
  await page.reload()
  await expect(page.getByTestId('settings.visible')).toHaveAttribute('aria-checked', 'false')
  await page.goto('/profil')
  await expect(page.getByTestId('profile.hidden')).toBeVisible()

  // A member no longer finds him on the map nor opens his sheet.
  const member = await pageFor(browser, mia)
  try {
    await mapOnWeekend(member, fabiProfile.weekendId)
    await expect(member.locator(`[data-member-id="${fabi.id}"]`)).toHaveCount(0)
    await member.goto(`/karte?mitglied=${fabi.id}`)
    await expect(member.getByTestId('member.unavailable')).toBeVisible()

    // Shown again: she finds him once more and his hint is gone.
    await openSettings(page)
    await page.getByTestId('settings.visible').click()
    await expect(page.getByTestId('settings.visible')).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => hiddenOf(fabi)).toBe(false)
    await page.goto('/profil')
    await expect(page.getByTestId('profile.name')).toBeVisible()
    await expect(page.getByTestId('profile.hidden')).toHaveCount(0)

    await mapOnWeekend(member, fabiProfile.weekendId)
    // Both live in the same city, so the two faces are one group until the deepest zoom.
    await unfoldAroundMe(member)
    await expect(member.locator(`[data-member-id="${fabi.id}"]`)).toBeVisible()
    await member.goto(`/karte?mitglied=${fabi.id}`)
    await expect(member.getByTestId('member.sheet')).toContainText('Fabi Verborgen')
  } finally {
    await member.context().close()
  }
})
