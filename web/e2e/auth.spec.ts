import { expect, test } from '@playwright/test'
import { signUpMember } from '../tests/support/member'
import {
  createInviteCode,
  emailCooldown,
  mistype,
  readMailedCode,
  uniqueEmail,
} from '../tests/support/stack'

/**
 * The way in, on a phone, against the real stack: the code is read out of
 * Mailpit the way a member reads it out of her inbox. Together with
 * docs/parity.md this is the behavioral reference for any native port
 * (SPEC.md §8, §12).
 */

test('a new address signs up with an invite code and ends up signed in', async ({ page }) => {
  const email = uniqueEmail('e2e-signup')
  const invite = await createInviteCode({ maxUses: 1 })

  await page.goto('/')
  await expect(page).toHaveURL(/\/sign-in$/)
  // The public name, never the repo's (docs/DESIGN.md §6): the wordmark is the heading, the
  // document title says it too.
  await expect(page.getByRole('heading', { level: 1, name: 'Bookretreats with Nina' })).toBeVisible()
  await expect(page).toHaveTitle('Bookretreats')
  await expect(page.locator('body')).not.toContainText('Trappist')

  // One entry screen: the address decides what comes next, nobody picks.
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()

  await expect(page).toHaveURL(/\/sign-up$/)
  await expect(page.getByText(email)).toBeVisible()
  await page.getByTestId('signUp.inviteCode').fill(invite)
  await page.getByTestId('signUp.terms').check()
  await page.getByTestId('signUp.submit').click()

  await expect(page).toHaveURL(/\/verify$/)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))

  // A new member's profile is empty, so the gate sends her to the wizard
  // (e2e/shell.spec.ts); the wizard itself is covered by its own flow.
  await expect(page).toHaveURL(/\/profil\/assistent/)

  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.email')).toHaveText(email)
  await page.getByTestId('settings.signOut').click()
  await expect(page).toHaveURL(/\/sign-in$/)
})

test('a member signs in on a phone that has never seen her', async ({ page }) => {
  const member = await signUpMember()
  await emailCooldown()

  await page.goto('/')
  await page.getByTestId('signIn.email').fill(member.email)
  await page.getByTestId('signIn.submit').click()

  // Known address: straight to the code, no invite step.
  await expect(page).toHaveURL(/\/verify$/)
  await expect(page.getByText(member.email)).toBeVisible()

  await page.getByTestId('verify.code').fill(await readMailedCode(member.email))

  await expect(page).toHaveURL(/\/profil\/assistent/)
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.email')).toHaveText(member.email)
})

test('a mistyped code is refused and the field is cleared for another go', async ({ page }) => {
  const member = await signUpMember()
  await emailCooldown()

  await page.goto('/')
  await page.getByTestId('signIn.email').fill(member.email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)

  const mailed = await readMailedCode(member.email)
  await page.getByTestId('verify.code').fill(mistype(mailed))

  await expect(page.getByTestId('verify.error')).toHaveText(
    'Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.',
  )
  await expect(page.getByTestId('verify.code')).toHaveValue('')
  await expect(page).toHaveURL(/\/verify$/)
})

test('the pending address survives the app being relaunched', async ({ page }) => {
  const member = await signUpMember()
  await emailCooldown()

  await page.goto('/')
  await page.getByTestId('signIn.email').fill(member.email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)

  // iOS kills the installed app while she is in Mail and relaunches it at the
  // start URL, which is the whole reason the address is persisted.
  await page.goto('/')

  await expect(page).toHaveURL(/\/verify$/)
  await expect(page.getByText(member.email)).toBeVisible()
})
