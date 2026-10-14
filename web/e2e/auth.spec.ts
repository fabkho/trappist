import { expect, test } from '@playwright/test'
import {
  accountExists,
  createInviteCode,
  emailCooldown,
  mailCount,
  readMailedCode,
  sleep,
  uniqueEmail,
} from '../tests/support/stack'

/**
 * The way in, on a phone, against the real stack: the code is read out of
 * Mailpit the way a member reads it out of her inbox. Together with
 * docs/parity.md this is the behavioral reference for any native port
 * (SPEC.md §8, §12).
 *
 * One journey: an invite link prefills the sign-up step, she signs up, signs out
 * and signs in again with the same address, which never sees the invite step.
 * A mistyped code and the resend limit are rules (tests/sign-in.test.ts), where
 * the route guard sends her is tests/route-guard.test.ts.
 */

test('a new address signs up from an invite link, signs out and signs in again', async ({ page }) => {
  const email = uniqueEmail('e2e-signup')
  const invite = await createInviteCode({ maxUses: 1 })

  // The link's code is in the address, in whatever case it was typed.
  await page.goto(`/sign-in?code=${invite.toLowerCase()}`)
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
  // Prefilled, and still hers to change.
  const field = page.getByTestId('signUp.inviteCode')
  await expect(field).toHaveValue(invite)
  await field.fill('ANDERS')
  await expect(field).toHaveValue('ANDERS')
  await field.fill(invite)
  await page.getByTestId('signUp.terms').check()
  await page.getByTestId('signUp.submit').click()

  await expect(page).toHaveURL(/\/verify$/)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))

  // A new member's profile is empty, so the gate sends her to the wizard
  // (tests/route-guard.test.ts); the wizard itself is covered by its own flow.
  await expect(page).toHaveURL(/\/profil\/assistent/)
  expect(await accountExists(email)).toBe(true)

  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.email')).toHaveText(email)
  await page.getByTestId('settings.signOut').click()
  await expect(page).toHaveURL(/\/sign-in$/)

  // Signing in again, on a phone that has just seen her: a known address goes straight to the code,
  // the link's code plays no part.
  await emailCooldown(email)
  const before = await mailCount(email)
  await page.goto(`/sign-in?code=${invite}`)
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  await expect(page.getByText(email)).toBeVisible()
  // The newest mail is the sign-up's until this one lands.
  for (let i = 0; i < 50 && (await mailCount(email)) === before; i++) await sleep(200)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))

  await expect(page).toHaveURL(/\/profil\/assistent/)
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.email')).toHaveText(email)
})
