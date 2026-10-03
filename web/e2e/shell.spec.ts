import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, readMailedCode, sleep } from '../tests/support/stack'
import { ageFrom } from '../app/data/profile'

/**
 * The signed-in shell on a phone: the gate (spec 4.1 U5, #5), the tab bar, Mein
 * Profil and Einstellungen. Members are created through the data layer; only the
 * way in is driven through the screens, as a member would.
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

test.describe('an unfinished profile', () => {
  test('is sent to the wizard after signing in and finds Karte and Inbox locked', async ({ page }) => {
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
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(page.getByTestId('locked.inbox')).toBeVisible()
    await expect(page.getByTestId('inbox.placeholder')).toHaveCount(0)

    // "Profil fertig machen" leads back to the wizard.
    await page.getByTestId('locked.finish').click()
    await expect(page).toHaveURL(/\/profil\/assistent/)
  })

  test('opens at the wizard from `/` as well, and sees what she has so far on Mein Profil', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    await signIn(page, member)
    await expect(page).toHaveURL(/\/profil\/assistent/)

    await page.goto('/')
    await expect(page).toHaveURL(/\/profil\/assistent/)

    await page.goto('/profil')
    await expect(page.getByTestId('profile.name')).toHaveText('Ida Testerin')
    await expect(page.getByTestId('profile.initials')).toHaveText('IT')
    await expect(page.getByTestId('profile.edit')).toHaveCount(0)
    await expect(page.getByTestId('profile.weekends')).toHaveCount(0)
    await expect(page.getByTestId('profile.unfinished')).toBeVisible()
    await page.getByTestId('profile.finish').click()
    await expect(page).toHaveURL(/\/profil\/assistent/)
  })

  test('can still sign out from Einstellungen', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    await signIn(page, member)
    await expect(page).toHaveURL(/\/profil\/assistent/)

    await page.goto('/profil/einstellungen')
    await page.getByTestId('settings.signOut').click()
    await expect(page).toHaveURL(/\/sign-in$/)
  })
})

test.describe('a finished profile', () => {
  test('lands on an open Karte, with open tabs and placeholders', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    await completeMember(member)
    await signIn(page, member)

    await expect(page).toHaveURL(/\/karte$/)
    await expect(page.getByTestId('karte.markerMe')).toBeVisible()
    await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
    await expect(page.getByTestId('tabs.inboxLocked')).toHaveCount(0)
    await expect(page.getByTestId('tabs.karte')).toHaveAttribute('aria-current', 'page')

    await page.getByTestId('tabs.inbox').click()
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(page.getByTestId('inbox.empty')).toBeVisible()
    await expect(page.getByTestId('tabs.inbox')).toHaveAttribute('aria-current', 'page')

    // `/` leads on to Karte, and so does a relaunch at a tab: no flash of the lock.
    await page.goto('/')
    await expect(page).toHaveURL(/\/karte$/)
    await page.goto('/inbox')
    await expect(page.getByTestId('inbox.empty')).toBeVisible()
    await expect(page.getByTestId('locked.inbox')).toHaveCount(0)
  })

  test('shows her profile in tiles', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    const filled = await completeMember(member, {
      hate: [{ title: 'Der Alchimist', author: 'Paulo Coelho' }],
      bio: 'Ich lese im Zug und im Garten.',
      genres: ['klassiker', 'andere', 'fantasy-sf'],
      genreOther: 'Graphic Novels',
    })
    await signIn(page, member)
    await page.getByTestId('tabs.profil').click()
    await expect(page).toHaveURL(/\/profil$/)

    const age = ageFrom(filled.birthDate)
    await expect(page.getByTestId('profile.name')).toHaveText('Ida Testerin')
    await expect(page.getByTestId('profile.meta')).toHaveText(`${age} · ${filled.city}`)
    await expect(page.getByTestId('profile.initials')).toHaveText('IT')
    await expect(page.getByTestId('profile.unfinished')).toHaveCount(0)

    await expect(page.getByTestId('profile.weekends')).toContainText(filled.weekendTitle)
    await expect(page.getByTestId('profile.weekendCount')).toHaveText('1')
    // All three, in the order she picked them, "Andere" as her own word.
    await expect(page.getByTestId('profile.genres')).toContainText('Lieblingsgenres')
    await expect(page.getByTestId('profile.genres').getByTestId('profile.genre')).toHaveText([
      'Klassiker',
      'Graphic Novels',
      'Fantasy & Science-Fiction',
    ])
    await expect(page.getByTestId('profile.hate')).toContainText('Der Alchimist')
    await expect(page.getByTestId('profile.top')).toContainText('Middlemarch — George Eliot')
    await expect(page.getByTestId('profile.about')).toContainText('Ich lese im Zug und im Garten.')

    await expect(page.getByTestId('profile.edit')).toHaveAttribute('href', '/profil/bearbeiten')
  })

  test('leaves out the optional tiles she has not filled', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    await completeMember(member)
    await signIn(page, member)
    await expect(page).toHaveURL(/\/karte$/)
    await page.goto('/profil')

    await expect(page.getByTestId('profile.top')).toBeVisible()
    await expect(page.getByTestId('profile.hate')).toHaveCount(0)
    await expect(page.getByTestId('profile.about')).toHaveCount(0)
  })

  test('signs out from Einstellungen', async ({ page }) => {
    const member = await signUpMember('Ida Testerin')
    await completeMember(member)
    await signIn(page, member)
    await expect(page).toHaveURL(/\/karte$/)

    await page.getByTestId('tabs.profil').click()
    await page.getByTestId('profile.settings').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
    await expect(page.getByTestId('settings.email')).toHaveText(member.email)
    // The legal pages are the app's own since #22 (e2e/settings.spec.ts).
    await expect(page.getByTestId('settings.privacy')).toHaveAttribute('href', '/rechtliches/datenschutz')
    await expect(page.getByTestId('settings.imprint')).toHaveAttribute('href', '/rechtliches/impressum')
    await expect(page.getByTestId('tabs.profil')).toHaveAttribute('aria-current', 'page')

    await page.getByTestId('settings.signOut').click()
    await expect(page).toHaveURL(/\/sign-in$/)

    // Behind the code again, and nothing of the last member is left over.
    await page.goto('/karte')
    await expect(page).toHaveURL(/\/sign-in$/)
  })
})

test('the gate opens when the profile flips to complete, without a reload', async ({ page }) => {
  const member = await signUpMember('Ida Testerin')
  await signIn(page, member)
  await expect(page).toHaveURL(/\/profil\/assistent/)

  await page.goto('/karte')
  await expect(page.getByTestId('locked.karte')).toBeVisible()

  // What the wizard does on its last step: the profile is completed, then the
  // store loads it again. Done here behind the app's back, then the store
  // is told the same way the wizard tells it.
  await completeMember(member)
  await page.evaluate(async () => {
    const app = (window as unknown as { useNuxtApp: () => { $pinia: { _s: Map<string, { load(): Promise<boolean> }> } } }).useNuxtApp()
    await app.$pinia._s.get('profile')!.load()
  })

  await expect(page.getByTestId('locked.karte')).toHaveCount(0)
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
  await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
})
