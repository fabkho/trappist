import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { profileOf } from './support/wizard'
import { signInWithSession } from './support/session'
import { sql } from '../tests/support/stack'

/**
 * Profil bearbeiten never waits (like the wizard, #40): a row's sheet „Sichern“ checks the field on the
 * device, queues the write, the profile shows it at once and the sheet closes on `/profil/bearbeiten`. The
 * database's answer comes later: no connection is the calm line. One journey: the change reaches the database,
 * slow or offline. A refused edit (its sentence under the row's group) is the save queue's rule
 * (tests/save-queue.test.ts, tests/profile-rules.test.ts). The old address of a section
 * (`/profil/bearbeiten/bio`) opens that row's sheet. Members are made through the data layer; each page
 * starts signed in.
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
  // The flow has several 2 s writes (and every page load waits 2 s on `my_role`, a POST) and one offline round
  // trip: 30 s was its budget, Haustiere adds a sheet. 36 s on a laptop; the release runner's two cores take
  // up to 40% longer (run 38426866900: 5.7 min for the suite where 1.13.1's took 4.1), and a bare 45 s there
  // ended the flow while the last write was still on its way (the config's CI base of 60 s was lowered by it).
  test.setTimeout(process.env.CI ? 120_000 : 45_000)
  const member = await memberOnProfile(page, { bio: 'Früher.' })

  // Haustiere: a row with a sheet of chips, on screen at once like the rest and in the database a moment later.
  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.pets').click()
  await page.getByTestId('profileEdit.sheet.pet.cat').click()
  await page.getByTestId('profileEdit.sheet.pet.horse').click()
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.pets')).toContainText('🐱 🐴', { timeout: 1_500 })
  await expect
    .poll(async () => (await sql<{ pets: string[] | null }>('select pets from public.profiles where id = $1', [member.id]))[0]!.pets)
    .toEqual(['cat', 'horse'])

  await slowWrites(page, 2_000)

  // The server takes 2 s: the profile shows the text at once. The old address of her words' section leads to
  // the page and opens the sheet of „Über mich“.
  await page.goto('/profil/bearbeiten/bio')
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/)
  await expect(page.getByTestId('wizardBio.text')).toHaveValue('Früher.')
  await page.getByTestId('wizardBio.text').fill('Ich lese jetzt langsamer.')
  const tapped = Date.now()
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden({ timeout: 1_500 })
  await expect(page.getByTestId('profileEdit.bio')).toContainText('Ich lese jetzt langsamer.', { timeout: 1_500 })
  expect(Date.now() - tapped).toBeLessThan(1_500)
  // On screen already, not in the database yet.
  expect((await profileOf(member.email)).bio).toBe('Früher.')
  // Beruf and a link, two more rows with a sheet each: the TikTok sheet offers the name given on Instagram
  // as a chip, and nothing is filled in until she presses Sichern.
  await page.getByTestId('profileEdit.job').click()
  await page.getByTestId('profileEdit.sheet.job').fill('Buchhändlerin')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.heroJob')).toHaveText('Buchhändlerin', { timeout: 1_500 })
  await page.getByTestId('profileEdit.instagram').click()
  await page.getByTestId('profileEdit.sheet.link').fill('https://www.instagram.com/Lena.Liest/')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.instagram')).toContainText('@lena.liest', { timeout: 1_500 })
  await page.getByTestId('profileEdit.tiktok').click()
  const chip = page.getByTestId('profileEdit.sheet.linkChip')
  await expect(chip).toHaveText('@lena.liest übernehmen')
  await expect(page.getByTestId('profileEdit.sheet.link')).toHaveValue('')
  await chip.click()
  await expect(page.getByTestId('profileEdit.sheet.link')).toHaveValue('lena.liest')
  await expect(chip).toHaveCount(0)
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.tiktok')).toContainText('@lena.liest', { timeout: 1_500 })

  // Mein Profil shows it at once too, from the store. Back on Bearbeiten leads up to it: that screen
  // carries no tab bar, so the tab is not the way there.
  await page.getByTestId('profileEdit.back').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.about')).toContainText('Ich lese jetzt langsamer.', { timeout: 1_500 })
  // Under „Online“ the row is the link: platform, @name, ↗. Her Beruf stands under her name in the head.
  await expect(page.getByTestId('profile.tiktok')).toContainText('@lena.liest', { timeout: 1_500 })
  await expect(page.getByTestId('profile.job')).toHaveText('Buchhändlerin', { timeout: 1_500 })
  // Then it arrives, nothing refused.
  await expect.poll(async () => (await profileOf(member.email)).bio, { timeout: 15_000 }).toBe('Ich lese jetzt langsamer.')
  await expect
    .poll(async () => (await sql<{ job: string | null }>('select job from public.profiles where id = $1', [member.id]))[0]!.job, { timeout: 15_000 })
    .toBe('Buchhändlerin')
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
  await expect(page.getByTestId('profile.saving')).toHaveCount(0)

  // Offline: Speichern still returns at once and says it will save once she is online. The screen is
  // opened the app's own way first (the dev server hands out a screen's code when it is first
  // opened; the installed app has it all precached), then the connection goes.
  await page.getByTestId('profile.edit').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await page.getByTestId('profileEdit.bio').click()
  await expect(page.getByTestId('wizardBio.text')).toHaveValue('Ich lese jetzt langsamer.')
  await context.setOffline(true)
  await page.getByTestId('wizardBio.text').fill('Im Zug geschrieben.')
  await page.getByTestId('profileEdit.sheet.action').click()
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden({ timeout: 1_500 })
  await expect(page.getByTestId('profileEdit.saving')).toHaveText(OFFLINE_LINE, { timeout: 10_000 })
  // The quiet line stands on Mein Profil too, so back leads up to it.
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
