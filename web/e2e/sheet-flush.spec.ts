import { expect, test, type Locator } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from './support/session'

/**
 * Sheets stand on the screen's bottom edge (r10). 1.16.0's `bottom-screen` utility was read by Tailwind as
 * `bottom-<spacing>` and `--spacing-screen` (20 px) beat it, so every sheet stood 20 px short of the viewport's
 * bottom with the page showing under it, on iPhone and Android alike. The flow reads the bottom edge of a UiSheet
 * (Profil bearbeiten → Haustiere) and of the member sheet at rest: no keyboard, nothing dragged.
 *
 * It runs in the default project (WebKit, iPhone 15) and in `android` (Chromium, Pixel 7; playwright.config.ts).
 */

/** The sheet is in place: its animations are over and its top edge has stayed put for a quarter of a second. */
async function standsStill(sheet: Locator) {
  await expect
    .poll(() =>
      sheet.evaluate(
        (el) =>
          new Promise<boolean>((resolve) => {
            const before = el.getBoundingClientRect().top
            setTimeout(() => resolve(el.getAnimations().length === 0 && before === el.getBoundingClientRect().top), 250)
          }),
      ),
    )
    .toBe(true)
}

/**
 * How far the sheet's bottom edge is above the viewport's (0 = flush), and the numbers that explain it. The member
 * sheet is a full-height surface slid down to its detent (Vaul's `translate3d`), so its bottom edge is measured where
 * it would stand without that slide; `covered` is whether it still reaches the screen's bottom, i.e. no page shows
 * under it.
 */
async function gapUnder(sheet: Locator) {
  return sheet.evaluate((el) => {
    const root = document.documentElement
    const style = getComputedStyle(el)
    const slide = style.transform === 'none' ? 0 : new DOMMatrix(style.transform).m42
    const bottom = el.getBoundingClientRect().bottom
    return {
      gap: Math.round(root.clientHeight - (bottom - slide)),
      covered: bottom >= root.clientHeight - 1,
      bottom: style.bottom,
      pan: root.style.getPropertyValue('--viewport-pan') || '0px',
    }
  })
}

test('a UiSheet and the member sheet stand flush on the screen’s bottom', async ({ page }) => {
  const lena = await signUpMember('Lena Sommer')
  await completeMember(lena, {})
  const ida = await signUpMember('Ida Testerin')
  await completeMember(ida, {})
  await signInWithSession(page, lena)

  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.pets').click()
  const sheet = page.getByTestId('profileEdit.sheet')
  await expect(sheet).toBeVisible()
  await standsStill(sheet)
  const ui = await gapUnder(sheet)
  expect(Math.abs(ui.gap), JSON.stringify(ui)).toBeLessThanOrEqual(1)
  expect(ui.covered).toBe(true)
  await page.getByTestId('profileEdit.sheet.cancel').click()
  await expect(sheet).toBeHidden()

  await page.goto(`/karte?mitglied=${ida.id}`)
  const member = page.getByTestId('member.sheet')
  await expect(member).toBeVisible()
  await expect(page.getByTestId('member.name')).toHaveText('Ida Testerin')
  await standsStill(member)
  const mine = await gapUnder(member)
  expect(Math.abs(mine.gap), JSON.stringify(mine)).toBeLessThanOrEqual(1)
  expect(mine.covered).toBe(true)
})
