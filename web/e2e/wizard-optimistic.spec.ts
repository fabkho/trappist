import { expect, test, type Page } from '@playwright/test'
import { booksOf, createNamedWeekend, profileOf, signUpThroughScreens, stubGeoapify } from './support/wizard'

/**
 * The wizard never waits on the network (owner's decision): "Weiter" checks
 * the step on the phone and moves on at once, the writes follow in the
 * background (the save queue). The one journey only a browser proves: the
 * connection goes away mid-wizard, she goes on, and everything she answered
 * arrives, in order, once she is back. A refused write, a reload with input
 * not yet sent, and the city search's provider are rules (tests/save-queue.test.ts,
 * tests/draft.test.ts, tests/cities.test.ts).
 */

/** On `name`, and its form is in (the slide-through has finished), so taps reach it. */
async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

async function fillAbout(page: Page, city = 'Freiburg im Breisgau') {
  await page.getByTestId('wizardAbout.name').fill('Ida Testerin')
  await page.getByTestId('wizardAbout.birthDate').fill('1990-06-15')
  await page.getByTestId('wizardAbout.city').fill('Freib')
  await page.getByTestId('wizardAbout.cityResult').filter({ hasText: city }).click()
  await expect(page.getByTestId('wizardAbout.city')).toHaveValue(city)
}

test('offline during steps 2 to 4: she goes on, and it all arrives once she is back', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await stubGeoapify(page)
  const weekend = await createNamedWeekend()
  const email = await signUpThroughScreens(page, 'e2e-offline', { weekendId: weekend.id })

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page)
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await expect.poll(async () => (await profileOf(email)).wizard_step).toBe('about')

  await context.setOffline(true)
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Die Wellen')
  await page.getByTestId('wizardTop.author').first().fill('Virginia Woolf')
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')

  // Nothing got through, and she is told so, calmly: no modal, no red.
  const status = page.getByTestId('wizard.status')
  await expect(status).toHaveText('Wird gespeichert, sobald du wieder online bist.')
  await expect(status).toHaveAttribute('role', 'status')
  // The slide has settled (the new title has the focus) before the picture.
  await expect(page.getByTestId('wizard.title')).toBeFocused()
  expect((await profileOf(email)).wizard_step).toBe('about')
  expect(await booksOf(email, 'top')).toEqual([])

  // Back online: everything she answered arrives, in order, without her doing anything.
  await context.setOffline(false)
  await expect.poll(async () => (await profileOf(email)).wizard_step, { timeout: 40_000 }).toBe('top')
  expect(await booksOf(email, 'top')).toEqual(['Die Wellen'])
  expect((await profileOf(email)).genres).toEqual(['lyrik'])
  await expect(status).toHaveText('')

  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'bio')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'more')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'done')
  expect((await profileOf(email)).completed_at).not.toBeNull()
})
