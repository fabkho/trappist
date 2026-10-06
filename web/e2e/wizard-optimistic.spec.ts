import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import {
  booksOf,
  createNamedWeekend,
  profileOf,
  signUpThroughScreens,
  stubGeoapify,
  stubPhoton,
} from './support/wizard'

/**
 * The wizard never waits on the network (owner's decision): "Weiter" checks
 * the step on the phone and moves on at once, the writes follow in the
 * background (the save queue), and only leaving the last step waits for them.
 * These flows slow the database down, take the connection away, have it
 * refuse something the phone let through, and reload halfway, and check that
 * every answer still arrives. Screenshots of the quiet states go to
 * /tmp/trappist-optimistic-shots/.
 */

const SHOTS = '/tmp/trappist-optimistic-shots'
mkdirSync(SHOTS, { recursive: true })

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

/**
 * Taps "Weiter" and measures, in the page, from the tap to the next step's
 * form being in the document: what she waits for.
 */
async function timedNext(page: Page, next: string): Promise<number> {
  await page.evaluate((next) => {
    const w = window as unknown as { __nextShown?: Promise<number> }
    w.__nextShown = new Promise((resolve) => {
      let tappedAt = 0
      const shown = () =>
        document.querySelector(`[data-testid="wizard.content"][data-step="${next}"]`)
      const observer = new MutationObserver(() => {
        if (tappedAt && shown()) {
          observer.disconnect()
          resolve(performance.now() - tappedAt)
        }
      })
      observer.observe(document.body, { childList: true, subtree: true })
      document.addEventListener(
        'click',
        (event) => {
          if ((event.target as Element).closest('[data-testid="wizard.next"]'))
            tappedAt = performance.now()
        },
        { capture: true, once: true },
      )
    })
  }, next)
  await page.getByTestId('wizard.next').click()
  return await page.evaluate(() => (window as unknown as { __nextShown: Promise<number> }).__nextShown)
}

/** Every write to the database (REST and RPC, not reads) answers `ms` later. */
async function slowWrites(page: Page, ms: number) {
  await page.route('**/rest/v1/**', async (route) => {
    if (route.request().method() !== 'GET') await new Promise((r) => setTimeout(r, ms))
    await route.fallback()
  })
}

test('every Weiter is instant while each save takes 2 s, and Fertig waits for all of them', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await stubGeoapify(page)
  const weekend = await createNamedWeekend()
  const email = await signUpThroughScreens(page, 'e2e-instant', { weekendId: weekend.id })
  await slowWrites(page, 2_000)

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page)

  const waits: Record<string, number> = {}
  waits.about = await timedNext(page, 'photo')
  await step(page, 'photo')
  // On screen already, not in the database yet.
  expect((await profileOf(email)).name).toBeNull()
  // Her initials follow what she typed, before the database has it.
  await expect(page.getByTestId('wizardPhoto.initials')).toHaveText('IT')
  await page.getByTestId('wizard.tertiary').click()

  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await page.getByTestId('wizardWeekends.genre.krimi-thriller').click()
  waits['weekends-genre'] = await timedNext(page, 'top')

  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Middlemarch')
  waits.top = await timedNext(page, 'hate')

  await step(page, 'hate')
  await page.getByTestId('wizardHate.title').first().fill('Ratgeber')
  waits.hate = await timedNext(page, 'bio')

  await step(page, 'bio')
  await page.getByTestId('wizardBio.text').fill('Ich lese langsam.')
  waits.bio = await timedNext(page, 'more')

  await step(page, 'more')
  // The press: the button sinks under the finger ("Andrücken"), no spinner.
  const next = page.getByTestId('wizard.next')
  await next.hover()
  await page.mouse.down()
  await expect(next).toHaveAttribute('data-pressed', 'true')
  // Slid off before letting go: no tap, the button settles back.
  await page.mouse.move(0, 0)
  await page.mouse.up()
  await expect(next).not.toHaveAttribute('data-pressed', 'true')
  await expect(next.locator('svg.animate-spin')).toHaveCount(0)

  test.info().annotations.push({ type: 'weiter-ms', description: JSON.stringify(waits) })
  console.log('Weiter → next step (ms):', waits)
  for (const [from, ms] of Object.entries(waits)) {
    expect(ms, `Weiter on ${from}`).toBeLessThan(300)
  }

  // Fertig: the one wait. The queue is still sending; after a moment the
  // footer says so, quietly.
  await page.getByTestId('wizardMore.drink.tee').click()
  await next.click()
  await expect(page.getByTestId('wizard.status')).toHaveAttribute('data-kind', 'finishing')
  await expect(page.getByTestId('wizard.status')).toHaveText('Einen Moment, dein Profil wird fertig …')
  await expect(next).toHaveAttribute('aria-busy', 'true')
  await page.screenshot({ path: `${SHOTS}/done-wait.png` })

  // A dozen writes at 2 s each are still in line.
  await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht', {
    timeout: 60_000,
  })
  await step(page, 'done')

  // Everything reached the database before the done screen.
  const row = await profileOf(email)
  expect(row).toMatchObject({
    name: 'Ida Testerin',
    birth_date: '1990-06-15',
    city: 'Freiburg im Breisgau',
    genres: ['krimi-thriller'],
    bio: 'Ich lese langsam.',
    wizard_step: 'more',
  })
  expect(row.completed_at).not.toBeNull()
  expect(await booksOf(email, 'top')).toEqual(['Middlemarch'])
  expect(await booksOf(email, 'hate')).toEqual(['Ratgeber'])
})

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
  await page.screenshot({ path: `${SHOTS}/offline-status.png` })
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

test('a write the server refuses is surfaced with its sentence and the way back', async ({
  page,
}) => {
  // A place the search offers but the database will not take (outside Germany):
  // the one rule the phone cannot check for itself.
  await stubGeoapify(page, {
    extra: [
      {
        city: 'Freiburg an der Grenze',
        state: 'Bayern',
        country_code: 'de',
        result_type: 'city',
        lat: 48.2082,
        lon: 16.3738,
      },
    ],
  })
  const email = await signUpThroughScreens(page, 'e2e-refused')

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page, 'Freiburg an der Grenze')
  await page.getByTestId('wizard.next').click()

  // She is on the next step already when the refusal comes back.
  await step(page, 'photo')
  await expect(page.getByTestId('wizard.refusalSentence')).toHaveText(
    'Bitte wähle einen Ort in Deutschland.',
  )
  await expect(page.getByTestId('wizard.refusalGo')).toHaveText('Zu „Über dich“')
  await page.getByTestId('wizard.refusalGo').click()

  // Back on the step: her answers are all still there, the sentence under the city.
  await step(page, 'about')
  await expect(page.getByTestId('wizardAbout.name')).toHaveValue('Ida Testerin')
  await expect(page.getByTestId('wizardAbout.cityError')).toHaveText(
    'Bitte wähle einen Ort in Deutschland.',
  )
  await expect(page.getByTestId('wizard.refusal')).toHaveCount(0)
  expect((await profileOf(email)).city).toBeNull()

  await page.getByTestId('wizardAbout.city').fill('Freib')
  await page.getByTestId('wizardAbout.cityResult').filter({ hasText: 'Freiburg im Breisgau' }).click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await expect(page.getByTestId('wizard.refusal')).toHaveCount(0)
  await expect.poll(async () => (await profileOf(email)).city).toBe('Freiburg im Breisgau')
})

test('a reload mid-wizard keeps what she typed, sent or not', async ({ page }) => {
  await stubGeoapify(page)
  const weekend = await createNamedWeekend()
  const email = await signUpThroughScreens(page, 'e2e-reload', { weekendId: weekend.id })
  // Nothing reaches the database in this test: the draft alone has to carry it.
  await page.route('**/rest/v1/**', (route) =>
    route.request().method() === 'GET' ? route.fallback() : route.abort('internetdisconnected'),
  )

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page)
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await page.getByTestId('wizardWeekends.genre.romance').click()

  // Mid-step, nothing tapped yet: the app is reloaded (or iOS killed it).
  await page.reload()
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.genre.romance')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Orlando')

  // Through the gate's address after a relaunch: same step, same answers.
  await page.goto('/')
  await page.goto('/profil/assistent')
  await step(page, 'top')
  await expect(page.getByTestId('wizardTop.title').first()).toHaveValue('Orlando')
  await page.getByTestId('wizard.back').click()
  await step(page, 'weekends-genre')
  await page.getByTestId('wizard.back').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.back').click()
  await step(page, 'about')
  await expect(page.getByTestId('wizardAbout.name')).toHaveValue('Ida Testerin')
  await expect(page.getByTestId('wizardAbout.city')).toHaveValue('Freiburg im Breisgau')

  // The database has heard nothing of it all.
  expect(await profileOf(email)).toMatchObject({ name: null, wizard_step: null })
  // And it all goes once the connection is back.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.reload()
  await expect.poll(async () => (await profileOf(email)).wizard_step, { timeout: 30_000 }).toBe(
    'weekends-genre',
  )
  expect((await profileOf(email)).name).toBe('Ida Testerin')
})

test('the city search names Geoapify, and never falls back to Photon when Geoapify fails', async ({
  page,
}) => {
  const geoapify = await stubGeoapify(page)
  await signUpThroughScreens(page, 'e2e-cities')
  await page.goto('/profil/assistent')
  await step(page, 'about')

  await page.getByTestId('wizardAbout.city').fill('Freib')
  await expect(page.getByTestId('wizardAbout.cityResult')).toHaveCount(3)
  await expect(page.getByTestId('wizardAbout.cityResult').nth(1)).toContainText('Niedersachsen')
  const attribution = page.getByTestId('wizardAbout.attribution')
  await expect(attribution).toHaveText('Ortssuche: © Geoapify · © OpenStreetMap')
  await expect(attribution.getByRole('link', { name: '© Geoapify' })).toHaveAttribute(
    'href',
    'https://www.geoapify.com/',
  )
  await expect(attribution.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright',
  )
  expect(geoapify).toEqual(['Freib'])
  await attribution.scrollIntoViewIfNeeded()
  await expect(attribution).toBeInViewport()
  await page.waitForTimeout(400) // the field's smooth scroll settling, for the picture
  await page.screenshot({ path: `${SHOTS}/city-results.png` })

  // Geoapify at its daily limit: the search says so; Photon is never asked
  // (#47: with a key, the privacy policy names Geoapify alone).
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await stubGeoapify(page, { status: 429 })
  const photon = await stubPhoton(page)
  await page.getByTestId('wizardAbout.city').fill('Freibu')
  await expect(page.getByText('Die Ortssuche antwortet gerade nicht.', { exact: false })).toBeVisible()
  expect(photon).toEqual([])
})
