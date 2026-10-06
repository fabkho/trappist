import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createInviteCode, readMailedCode, uniqueEmail } from '../tests/support/stack'
import { stubGeoapify } from './support/wizard'

/**
 * The screenshots for the members' install guide (`docs/guide/`, #29): one
 * fictional member, Ida from Freiburg, walks the whole way in — address,
 * invite code, mailed code, every step of the profile wizard — and every
 * screen she sees is written to `GUIDE_SHOTS`.
 *
 * It is a screenshot run, not an assertion suite (wizard.spec.ts and
 * auth.spec.ts are that), so it only waits for what it has to photograph.
 * Without `GUIDE_SHOTS=<dir>` the file is skipped, like `SETTINGS_SHOTS` in
 * settings.spec.ts, and it never runs on CI.
 *
 *   cd web
 *   source /tmp/guide-env.sh   # NUXT_PUBLIC_SUPABASE_URL / _ANON_KEY from `supabase status`
 *   GUIDE_SHOTS=$PWD/../docs/guide/img E2E_PORT=4395 NUXT_IGNORE_LOCK=1 \
 *     ./node_modules/.bin/playwright test e2e/guide.spec.ts --project=flows
 *
 * Her address carries the run's TEST_DOMAIN, so the global sweep takes her
 * away again; nothing of the seed is touched (the weekend she picks is only
 * linked to her, and the invite she really signs up with is the run's own).
 */

const SHOTS = process.env.GUIDE_SHOTS

/** What the pictures show instead of a fixture's address — the guide is read by members. */
const SHOWN_EMAIL = 'ida.b@beispiel.de'
/** The everyday invite code of the hosted app; the one in the pictures (README, seed). */
const SHOWN_INVITE = 'RETREAT26'
/** A seeded weekend, so the chip in the picture has a real retreat's name. */
const WEEKEND = 'Ein Austen-Herbst im Schwarzwald'
/** The city `stubGeoapify` answers with, and the one the pictures show. */
const CITY = 'Freiburg im Breisgau'

// iPhone 13 — the phone most of the members hold, and the width the guide is laid out for.
// German locale and a German clock, so the date field reads 22.04.1983 as it will on her phone.
// Twice the CSS pixels instead of the iPhone's three: still crisp in print, a third of the bytes.
test.use({
  ...devices['iPhone 13'],
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
})
test.skip(!SHOTS, 'Only with GUIDE_SHOTS=<dir>: this run writes screenshots, it checks nothing.')

/** One phone screen, as she sees it. */
async function shot(page: Page, name: string, { keepScroll = false } = {}) {
  mkdirSync(SHOTS!, { recursive: true })
  // A step that was scrolled while it was filled in is wound back: the picture starts
  // at the top of the screen, as she finds it.
  if (!keepScroll)
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('*'))
        if (element.scrollTop) element.scrollTop = 0
      window.scrollTo(0, 0)
    })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(SHOTS!, `${name}.png`) })
}

/**
 * The address in the picture. The flow needs a fixture's address (unique, on the
 * run's TEST_DOMAIN, swept afterwards); a member reading the guide needs to
 * recognise her own. So the sentence that carries it is retyped in the page just
 * before the shutter — in the picture only. Everything else is the app's own doing.
 */
async function showEmail(page: Page, fixture: string) {
  await page.evaluate(
    ([real, shown]) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeValue?.includes(real)) node.nodeValue = node.nodeValue.replaceAll(real, shown)
      }
    },
    [fixture, SHOWN_EMAIL] as const,
  )
}

test.describe('Anleitung', () => {
  test('Ida walks the whole way in, and every screen is photographed', async ({ page }) => {
    test.setTimeout(180_000)
    await stubGeoapify(page)
    // The dev server's devtools button would sit in the corner of every picture.
    await page.addInitScript(() => {
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = '#nuxt-devtools-container { display: none !important; }'
        document.head.append(style)
      })
    })

    const email = uniqueEmail('ida')
    const invite = await createInviteCode({ maxUses: 1 })

    // 1 — the way in: one address, nothing else.
    await page.goto('/')
    await expect(page).toHaveURL(/\/sign-in$/)
    await page.getByTestId('signIn.email').fill(SHOWN_EMAIL)
    await shot(page, '01-anmelden')
    await page.getByTestId('signIn.email').fill(email)
    await page.getByTestId('signIn.submit').click()

    // 2 — the invite gate. Photographed with the code the members are given; the
    // signup itself uses the run's own, so the seed's stock stays untouched.
    await expect(page).toHaveURL(/\/sign-up$/)
    await page.getByTestId('signUp.inviteCode').fill(SHOWN_INVITE)
    await page.getByTestId('signUp.terms').check()
    await showEmail(page, email)
    await shot(page, '02-einladungscode')
    await page.getByTestId('signUp.inviteCode').fill(invite)
    await page.getByTestId('signUp.submit').click()

    // 3 — the six digits out of the mail, before they are typed.
    await expect(page).toHaveURL(/\/verify$/)
    await expect(page.getByTestId('verify.code')).toBeVisible()
    await showEmail(page, email)
    await shot(page, '03-code')
    await page.getByTestId('verify.code').fill(await readMailedCode(email))
    await expect(page).toHaveURL(/\/profil\/assistent/)

    // 4 — Über dich: name, Geburtstag, Wohnort out of the search.
    await page.goto('/profil/assistent')
    await expect(page.locator('[data-testid="wizard.content"][data-step="about"]')).toBeVisible()
    await page.getByTestId('wizardAbout.name').fill('Ida Berger')
    await page.getByTestId('wizardAbout.birthDate').fill('1983-04-22')
    await page.getByTestId('wizardAbout.city').fill('Freib')
    await page.getByTestId('wizardAbout.cityResult').filter({ hasText: CITY }).click()
    await expect(page.getByTestId('wizardAbout.city')).toHaveValue(CITY)
    await shot(page, '04-ueber-dich')
    await page.getByTestId('wizard.next').click()

    // 5 — Dein Foto: her initials stand in, the step may be skipped.
    await expect(page.locator('[data-testid="wizard.content"][data-step="photo"]')).toBeVisible()
    await expect(page.getByTestId('wizardPhoto.initials')).toHaveText('IB')
    await shot(page, '05-foto')
    await page.getByTestId('wizard.tertiary').click()

    // 6 — Wochenenden und Genres: a seeded weekend and three genres.
    await expect(
      page.locator('[data-testid="wizard.content"][data-step="weekends-genre"]'),
    ).toBeVisible()
    await page.getByTestId('wizardWeekends.weekend').filter({ hasText: WEEKEND }).first().click()
    for (const genre of ['literarische-fiktion', 'klassiker', 'biografie-memoir']) {
      await page.getByTestId(`wizardWeekends.genre.${genre}`).click()
    }
    await shot(page, '06-wochenenden-genres')
    // The genres are the lower half of the same step, so they get their own picture.
    await page.getByTestId('wizardWeekends.genre.literarische-fiktion').scrollIntoViewIfNeeded()
    await shot(page, '07-genres', { keepScroll: true })
    await page.getByTestId('wizard.next').click()

    // 7 — Top 3.
    await expect(page.locator('[data-testid="wizard.content"][data-step="top"]')).toBeVisible()
    const topTitles = page.getByTestId('wizardTop.title')
    const topAuthors = page.getByTestId('wizardTop.author')
    await topTitles.nth(0).fill('Middlemarch')
    await topAuthors.nth(0).fill('George Eliot')
    await topTitles.nth(1).fill('Die Wand')
    await topAuthors.nth(1).fill('Marlen Haushofer')
    await shot(page, '08-top-3')
    await page.getByTestId('wizard.next').click()

    // 8 — Nicht meins: optional, "Überspringen" is right there.
    await expect(page.locator('[data-testid="wizard.content"][data-step="hate"]')).toBeVisible()
    await page.getByTestId('wizardHate.title').first().fill('Ratgeber')
    await shot(page, '09-nicht-meins')
    await page.getByTestId('wizard.next').click()

    // 9 — Über mich.
    await expect(page.locator('[data-testid="wizard.content"][data-step="bio"]')).toBeVisible()
    await page
      .getByTestId('wizardBio.text')
      .fill('Ich lese langsam, am liebsten abends. Gerade wieder Middlemarch, zum dritten Mal.')
    await shot(page, '10-ueber-mich')
    await page.getByTestId('wizard.next').click()

    // 9b — Mehr über dich, the last step, all optional; its button finishes the profile.
    await expect(page.locator('[data-testid="wizard.content"][data-step="more"]')).toBeVisible()
    await page.getByTestId('wizardMore.drink.tee').click()
    await expect(page.getByTestId('wizard.next')).toHaveText('Fertig')
    await shot(page, '10b-mehr-ueber-dich')
    await page.getByTestId('wizard.next').click()

    // 10 — Fertig: her own card, as the others will see it.
    await expect(page).toHaveURL(/\/profil\/assistent\/done$/)
    await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
    await shot(page, '11-fertig')
  })
})
