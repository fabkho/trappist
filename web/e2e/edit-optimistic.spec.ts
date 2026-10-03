import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { booksOf, profileOf } from './support/wizard'
import { signInWithSession } from './support/session'

/**
 * Profil bearbeiten never waits (like the wizard, #40): "Speichern" checks the
 * form on the device, queues the write, the profile shows it at once and she is
 * back on `/profil`. The database's answer comes later: a refusal as a banner
 * that leads back to the section, no connection as the calm line.
 * Members are made through the data layer; each page starts signed in.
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

test('Speichern returns at once while the server takes 2 s, and the change reaches the database', async ({
  page,
}) => {
  const member = await memberOnProfile(page, { bio: 'Früher.' })
  await slowWrites(page, 2_000)

  // Bio.
  await page.goto('/profil/bearbeiten/bio')
  await page.getByTestId('wizardBio.text').fill('Ich lese jetzt langsamer.')
  const tapped = Date.now()
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/, { timeout: 1_500 })
  await expect(page.getByTestId('profile.about')).toContainText('Ich lese jetzt langsamer.', {
    timeout: 1_500,
  })
  const waited = Date.now() - tapped
  console.log('Speichern → profile with the new text (ms):', waited)
  expect(waited).toBeLessThan(1_500)
  // On screen already, not in the database yet.
  expect((await profileOf(member.email)).bio).toBe('Früher.')

  // A second section straight after, while the first is still on its way.
  await page.getByTestId('profile.edit').click()
  await page.getByTestId('profileEdit.top').click()
  await page.getByTestId('wizardTop.title').nth(1).fill('Effi Briest')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/, { timeout: 1_500 })
  await expect(page.getByTestId('profile.top')).toContainText('Effi Briest', { timeout: 1_500 })

  // Both arrive, in order, and nothing refused.
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 15_000 }).toBe(
    'Ich lese jetzt langsamer.',
  )
  await expect
    .poll(() => booksOf(member.email, 'top'), { timeout: 15_000 })
    .toEqual(['Middlemarch', 'Effi Briest'])
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)
})

test('a refused edit puts the profile back and says why, with the way to the section', async ({
  page,
}) => {
  const member = await memberOnProfile(page)
  await slowWrites(page, 1_000)

  await page.goto('/profil/bearbeiten/top')
  await page.getByTestId('wizardTop.title').first().fill('')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/, { timeout: 1_500 })
  // Shown as saved for a moment ...
  await expect(page.getByTestId('profile.top')).toHaveCount(0)
  // ... until the database refuses: the list is back, the sentence stands.
  await expect(page.getByTestId('profile.refusalSentence')).toHaveText(
    'Mindestens ein Lieblingsbuch gehört zu deinem Profil.',
    { timeout: 10_000 },
  )
  await expect(page.getByTestId('profile.top')).toContainText('Middlemarch')
  expect(await booksOf(member.email, 'top')).toEqual(['Middlemarch'])

  // The banner outlives a reload and leads back to the section, showing what she entered.
  await page.reload()
  await expect(page.getByTestId('profile.refusalSentence')).toBeVisible()
  await page.getByTestId('profile.refusalGo').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/top$/)
  await expect(page.getByTestId('wizardTop.title').first()).toHaveValue('')
  await expect(page.getByTestId('wizardTop.booksError')).toHaveText(
    'Mindestens ein Lieblingsbuch gehört zu deinem Profil.',
  )
  await page.getByTestId('wizardTop.title').first().fill('Die Wahlverwandtschaften')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
  await expect
    .poll(() => booksOf(member.email, 'top'), { timeout: 10_000 })
    .toEqual(['Die Wahlverwandtschaften'])
})

test('offline, Speichern still returns at once and says it will save once she is online', async ({
  page,
  context,
}) => {
  const member = await memberOnProfile(page, { bio: 'Früher.' })
  // In the app's own way (the dev server hands out a screen's code when it is first opened;
  // the installed app has it all precached), then the connection goes.
  await page.goto('/profil')
  await page.getByTestId('profile.edit').click()
  await page.getByTestId('profileEdit.bio').click()
  await expect(page.getByTestId('wizardBio.text')).toHaveValue('Früher.')

  await context.setOffline(true)
  await page.getByTestId('wizardBio.text').fill('Im Zug geschrieben.')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/, { timeout: 1_500 })
  await expect(page.getByTestId('profile.saving')).toHaveText(OFFLINE_LINE, { timeout: 10_000 })
  expect((await profileOf(member.email)).bio).toBe('Früher.')
  // The profile already holds it (the weekend titles of the body need the network).
  await page.getByTestId('profile.edit').click()
  await expect(page.getByTestId('profileEdit.bio')).toContainText('Im Zug geschrieben.')

  // Back online (and a reload in between): the edit was kept on the device and goes out.
  await context.setOffline(false)
  await page.goto('/profil')
  await expect(page.getByTestId('profile.about')).toContainText('Im Zug geschrieben.')
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 20_000 }).toBe(
    'Im Zug geschrieben.',
  )
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
})
