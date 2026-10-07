import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'

/**
 * The signed-in shell on a phone: the gate (spec 4.1 U5, #5), the tab bar, Mein
 * Profil and Einstellungen. Members are created through the data layer; only the
 * way in is driven through the screens, as a member would. Two journeys: an unfinished
 * profile (to the wizard, the tabs locked, the gate opening when she completes) and a
 * finished one (Karte, open tabs, signing out). Where each address leads is the route
 * guard's rule (tests/route-guard.test.ts).
 */

/** Signs `member` in through the form, reading the code out of the mailbox. */
async function signIn(page: Page, member: Member) {
  await emailCooldown()
  const before = await mailCount(member.email)

  await page.goto('/')
  await page.getByTestId('signIn.email').fill(member.email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)

  // The code of the sign-up fixture is still the latest mail until the new one lands.
  for (let i = 0; i < 50 && (await mailCount(member.email)) === before; i++) await sleep(200)
  await page.getByTestId('verify.code').fill(await readMailedCode(member.email))
}

test('an unfinished profile is sent to the wizard, finds Karte and Inbox locked, and the gate opens on completion', async ({ page }) => {
  const member = await signUpMember('Ida Testerin')
  await signIn(page, member)

  // The wizard itself is built elsewhere; where she is sent is what counts here.
  await expect(page).toHaveURL(/\/profil\/assistent/)

  await page.goto('/karte')
  await expect(page.getByTestId('locked.karte')).toBeVisible()
  await expect(page.getByTestId('locked.missing')).toContainText('Es fehlen noch')
  await expect(page.getByTestId('tabs.karteLocked')).toBeVisible()
  await expect(page.getByTestId('tabs.inboxLocked')).toBeVisible()
  await expect(page.getByTestId('tabs.profilLocked')).toHaveCount(0)
  await expect(page.getByTestId('karte.canvas')).toHaveCount(0)

  await page.getByTestId('tabs.inbox').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(page.getByTestId('locked.inbox')).toBeVisible()

  // "Profil fertig machen" leads back to the wizard.
  await page.getByTestId('locked.finish').click()
  await expect(page).toHaveURL(/\/profil\/assistent/)

  // The gate opens when the profile flips to complete, without a reload. What the wizard does on
  // its last step: the profile is completed, then the store loads it again. Done here behind the
  // app's back, then the store is told the same way the wizard tells it.
  await page.goto('/karte')
  await expect(page.getByTestId('locked.karte')).toBeVisible()
  await completeMember(member)
  await page.evaluate(async () => {
    const app = (window as unknown as { useNuxtApp: () => { $pinia: { _s: Map<string, { load(): Promise<boolean> }> } } }).useNuxtApp()
    await app.$pinia._s.get('profile')!.load()
  })
  await expect(page.getByTestId('locked.karte')).toHaveCount(0)
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
  await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
})

test('a finished profile lands on an open Karte, with open tabs, and signs out from Einstellungen', async ({ page }) => {
  const member = await signUpMember('Ida Testerin')
  await completeMember(member)
  await signIn(page, member)

  await expect(page).toHaveURL(/\/karte$/)
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
  await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
  await expect(page.getByTestId('tabs.inboxLocked')).toHaveCount(0)
  await expect(page.getByTestId('tabs.karte')).toHaveAttribute('aria-current', 'page')

  await page.getByTestId('tabs.inbox').click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(page.getByTestId('inbox.empty')).toBeVisible()

  await page.getByTestId('tabs.profil').click()
  await page.getByTestId('profile.settings').click()
  await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  await expect(page.getByTestId('settings.email')).toHaveText(member.email)

  await page.getByTestId('settings.signOut').click()
  await expect(page).toHaveURL(/\/sign-in$/)

  // Behind the code again, and nothing of the last member is left over.
  await page.goto('/karte')
  await expect(page).toHaveURL(/\/sign-in$/)
})
