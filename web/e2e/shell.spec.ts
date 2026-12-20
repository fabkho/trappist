import { expect, test, type Page } from '@playwright/test'
import { ownPin } from './support/karte'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * The signed-in shell on a phone: the tab bar, Mein Profil and Einstellungen, the
 * legal pages (also offline) and signing out: the one smoke test of the app shell. The
 * member is created through the data layer; only the way in is driven through the screens,
 * as a member would. Where each address leads, and what an unfinished profile sees,
 * is the route guard's rule (tests/route-guard.test.ts), the update row and the switches
 * are tests/app-update.test.ts and tests/settings-store.test.ts.
 */

/** Signs `member` in through the form, reading the code out of the mailbox. */
async function signIn(page: Page, member: Member) {
  await seedFeatureIntroSeen(page, member.id)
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

test('a finished profile lands on an open Karte, with open tabs, reads the legal pages offline and signs out', async ({ page, context }) => {
  const member = await signUpMember('Ida Testerin')
  await completeMember(member)
  await signIn(page, member)

  await expect(page).toHaveURL(/\/karte$/)
  await expect(ownPin(page)).toBeVisible()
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

  // The legal pages open from here, and once the app is loaded their texts need no network.
  for (const id of ['settings.privacy', 'settings.terms', 'settings.imprint']) {
    await expect(page.getByTestId(id)).toBeVisible()
  }
  await expect(page.getByTestId('settings.privacy')).toHaveAttribute('href', '/rechtliches/datenschutz')
  await expect(page.getByTestId('settings.blocked')).toHaveAttribute('href', '/profil/einstellungen/blockiert')
  await expect(page.getByTestId('settings.editProfile')).toHaveAttribute('href', '/profil/bearbeiten')
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  const legalPages = [
    { id: 'settings.privacy', slug: 'datenschutz', title: 'Datenschutz', heading: 'Datenschutzerklärung' },
    { id: 'settings.terms', slug: 'nutzungsbedingungen', title: 'Nutzungsbedingungen', heading: 'Nutzungsbedingungen' },
    { id: 'settings.imprint', slug: 'impressum', title: 'Impressum', heading: 'Impressum' },
  ]
  for (const legal of legalPages) {
    await page.getByTestId(legal.id).click()
    await expect(page).toHaveURL(new RegExp(`/rechtliches/${legal.slug}$`))
    await expect(page.locator('[data-top-bar] h1')).toHaveText(legal.title)
    await expect(page.getByTestId('legal.heading')).toHaveText(legal.heading)
    // Final texts (#47): no draft banner, no placeholder left.
    await expect(page.getByTestId('legal.draft')).toHaveCount(0)
    await expect(page.getByTestId('legal.placeholder')).toHaveCount(0)
    await page.getByTestId('legal.back').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  }
  await context.setOffline(false)

  await page.getByTestId('settings.signOut').click()
  await expect(page).toHaveURL(/\/sign-in$/)

  // Behind the code again, and nothing of the last member is left over.
  await page.goto('/karte')
  await expect(page).toHaveURL(/\/sign-in$/)
})
