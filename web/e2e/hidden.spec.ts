import { mkdirSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { completeMember, signUpMember, type CompletedProfile, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * An admin hides her profile from members (SPEC.md §4.5, docs/parity.md
 * Einstellungen "Sichtbarkeit"): the switch "Für Mitglieder sichtbar" in the
 * settings, for admins only. Off, a member no longer finds her on the map and
 * her sheet does not open; her own profile says "Für Mitglieder ausgeblendet";
 * back on, everything is as before. With members of the flow's own, the admin
 * made one server-side (README), so the seed stays as it is.
 *
 * With `HIDE_SHOTS=<dir>` the flows leave screenshots there.
 */

const SHOTS = process.env.HIDE_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** The section in the middle of the screen, clear of the tab bar, for the screenshot. */
async function centre(page: Page, testid: string) {
  await page.getByTestId(testid).evaluate((el) => el.scrollIntoView({ block: 'center' }))
}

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

/** On the member's map, filtered to the admin's own weekend (nobody else's but the host's), so his face stands alone. */
async function mapOnWeekend(page: Page, weekendId: string) {
  await page.goto('/karte')
  await expect(page.getByTestId('karte.canvas')).toBeVisible()
  await page.locator(`[data-testid="karte.filter"][data-weekend-id="${weekendId}"]`).click()
}

test.describe('an admin hides his profile', () => {
  test.describe.configure({ mode: 'serial' })

  let fabi: Member
  let fabiProfile: CompletedProfile
  let mia: Member

  test.beforeAll(async () => {
    fabi = await signUpMember('Fabi Verborgen')
    mia = await signUpMember('Mia Sucherin')
    fabiProfile = await completeMember(fabi)
    await completeMember(mia)
    // Made an admin server-side, as the README does it.
    await sql(`update public.accounts set role = 'admin' where id = $1`, [fabi.id])
  })

  test('toggles it in Einstellungen; it stays across a reload and his profile says so', async ({ page }) => {
    await signInWithSession(page, fabi)
    await openSettings(page)

    const visible = page.getByTestId('settings.visible')
    await expect(page.getByTestId('settings.visibility')).toBeVisible()
    await expect(visible).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('settings.visibleNote')).toHaveText(
      'Ausgeblendet sehen dich Mitglieder weder auf der Karte noch als Profil. Die Orga sieht dich weiter.',
    )
    await centre(page, 'settings.visibility')
    await shot(page, 'settings-visible')

    await visible.click()
    await expect(visible).toHaveAttribute('aria-checked', 'false')
    await expect.poll(() => hiddenOf(fabi)).toBe(true)

    await page.reload()
    await expect(page.getByTestId('settings.visible')).toHaveAttribute('aria-checked', 'false')
    await centre(page, 'settings.visibility')
    await shot(page, 'settings-hidden')

    await page.goto('/profil')
    await expect(page.getByTestId('profile.hidden')).toHaveText('Für Mitglieder ausgeblendet')
    await shot(page, 'profile-hidden')
    // The hint leads to the switch.
    await page.getByTestId('profile.hidden').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  })

  test('a member no longer finds him on the map nor opens his sheet', async ({ browser }) => {
    const page = await pageFor(browser, mia)
    await mapOnWeekend(page, fabiProfile.weekendId)
    await expect(page.locator(`[data-member-id="${fabi.id}"]`)).toHaveCount(0)

    await page.goto(`/karte?mitglied=${fabi.id}`)
    await expect(page.getByTestId('member.unavailable')).toBeVisible()
    await page.context().close()
  })

  test('shown again, a member finds him once more and his hint is gone', async ({ page, browser }) => {
    await signInWithSession(page, fabi)
    await openSettings(page)
    const visible = page.getByTestId('settings.visible')
    await expect(visible).toHaveAttribute('aria-checked', 'false')
    await visible.click()
    await expect(visible).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => hiddenOf(fabi)).toBe(false)
    await page.goto('/profil')
    await expect(page.getByTestId('profile.name')).toBeVisible()
    await expect(page.getByTestId('profile.hidden')).toHaveCount(0)

    const member = await pageFor(browser, mia)
    await mapOnWeekend(member, fabiProfile.weekendId)
    await expect(member.locator(`[data-member-id="${fabi.id}"]`)).toBeVisible()
    await member.goto(`/karte?mitglied=${fabi.id}`)
    await expect(member.getByTestId('member.sheet')).toContainText('Fabi Verborgen')
    await member.context().close()
  })

  test('a refused switch goes back, with the sentence under it', async ({ page }) => {
    await signInWithSession(page, fabi)
    await page.route('**/rest/v1/rpc/set_profile_hidden', (route) => route.abort('internetdisconnected'))
    await openSettings(page)
    const visible = page.getByTestId('settings.visible')
    await expect(visible).toHaveAttribute('aria-checked', 'true')
    await visible.click()
    await expect(page.getByTestId('settings.visibleError')).toBeVisible()
    await expect(visible).toHaveAttribute('aria-checked', 'true')
    expect(await hiddenOf(fabi)).toBe(false)
  })
})

test('a member has no such switch', async ({ page }) => {
  const ida = await signUpMember('Ida Mitglied')
  await completeMember(ida)
  await signInWithSession(page, ida)
  await openSettings(page)
  await expect(page.getByTestId('settings.export')).toBeVisible()
  await expect(page.getByTestId('settings.visibility')).toHaveCount(0)
  await expect(page.getByTestId('settings.visible')).toHaveCount(0)
})
