import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { profileOf } from './support/wizard'
import { signInWithSession } from './support/session'

/**
 * Profil bearbeiten never waits (like the wizard, #40): "Speichern" checks the
 * form on the device, queues the write, the profile shows it at once and she is
 * back on `/profil/bearbeiten`. The database's answer comes later: no connection is the calm line.
 * One journey: the change reaches the database, slow or offline. A refused edit
 * (the banner back to the section) is the save queue's rule (tests/save-queue.test.ts,
 * tests/profile-rules.test.ts). Her words („Über mich“) are edited in „Über dich“, with her
 * name, birthday and city; the old address of their own section leads there. Members are made
 * through the data layer; each page starts signed in.
 */

const OFFLINE_LINE = 'Wird gespeichert, sobald du wieder online bist.'

/** Every write to the database (REST and RPC, not reads) answers `ms` later. */
async function slowWrites(page: Page, ms: number) {
  await page.route('**/rest/v1/**', async (route) => {
    if (route.request().method() !== 'GET') await new Promise((r) => setTimeout(r, ms))
    await route.fallback()
  })
}

async function memberOnProfile(page: Page, extras: Parameters<typeof completeMember>[1] = {}) {
  const member = await signUpMember('Lena Sommer')
  await completeMember(member, extras)
  await signInWithSession(page, member)
  return member
}

test('Speichern returns at once, slow or offline, and the change reaches the database', async ({ page, context }) => {
  const member = await memberOnProfile(page, { bio: 'Früher.' })
  await slowWrites(page, 2_000)

  // The server takes 2 s: the profile shows the text at once. Her words sit in „Über dich“ now,
  // under her name; the section of their own they had is gone.
  await page.goto('/profil/bearbeiten/bio')
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/about$/)
  await expect(page.getByTestId('wizardAbout.name')).toHaveValue('Lena Sommer')
  await page.getByTestId('wizardBio.text').fill('Ich lese jetzt langsamer.')
  const tapped = Date.now()
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/, { timeout: 1_500 })
  await expect(page.getByTestId('profileEdit.about')).toBeVisible({ timeout: 1_500 })
  expect(Date.now() - tapped).toBeLessThan(1_500)
  // Mein Profil shows it at once too, from the store. Back on Bearbeiten leads up to it: since #128 a
  // saved section stays there and that screen carries no tab bar, so the tab is not the way there.
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.about')).toContainText('Ich lese jetzt langsamer.', { timeout: 1_500 })
  // On screen already, not in the database yet; then it arrives, nothing refused.
  expect((await profileOf(member.email)).bio).toBe('Früher.')
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 15_000 }).toBe('Ich lese jetzt langsamer.')
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)

  // Offline: Speichern still returns at once and says it will save once she is online. The screen is
  // opened the app's own way first (the dev server hands out a screen's code when it is first
  // opened; the installed app has it all precached), then the connection goes.
  await page.getByTestId('profile.edit').click()
  await expect(page.getByTestId('profileEdit.bio')).toHaveCount(0)
  await page.getByTestId('profileEdit.about').click()
  await expect(page.getByTestId('wizardBio.text')).toHaveValue('Ich lese jetzt langsamer.')
  await context.setOffline(true)
  await page.getByTestId('wizardBio.text').fill('Im Zug geschrieben.')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/, { timeout: 1_500 })
  // The quiet line stands on Mein Profil alone, so back leads up to it (#128: the save stays on Bearbeiten).
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.saving')).toHaveText(OFFLINE_LINE, { timeout: 10_000 })
  expect((await profileOf(member.email)).bio).toBe('Ich lese jetzt langsamer.')

  // Back online (and a reload in between): the edit was kept on the device and goes out.
  await context.setOffline(false)
  await page.goto('/profil')
  await expect(page.getByTestId('profile.about')).toContainText('Im Zug geschrieben.')
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 20_000 }).toBe('Im Zug geschrieben.')
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
})
