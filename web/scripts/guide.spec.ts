import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { createInviteCode, readMailedCode, sql, uniqueEmail } from '../tests/support/stack'
import { stubPush } from '../e2e/support/push'
import { typeScreen } from '../e2e/support/screens'
import { enterBook, stubGeoapify } from '../e2e/support/wizard'

/**
 * The screenshots for the members' install guide (`docs/guide/`, #29): one
 * fictional member, Ida from Freiburg, walks the whole way in — address,
 * invite code, mailed code, all seven steps of the profile wizard, the done
 * screen with its offer to switch notifications on — and every screen she sees
 * is written to `docs/guide/img` (or `GUIDE_SHOTS=<dir>`).
 *
 * It is a script, not a test: it asserts nothing the suite does not (wizard.spec.ts
 * and auth.spec.ts are that), it only waits for what it has to photograph, and it is
 * not part of `pnpm e2e` or of CI. Run it with `pnpm guide` (playwright.guide.config.ts
 * starts the app and sweeps her fixtures afterwards, like the suite does):
 *
 *   cd web
 *   source /tmp/guide-env.sh   # NUXT_PUBLIC_SUPABASE_URL / _ANON_KEY from `supabase status`
 *   pnpm guide                 # GUIDE_SHOTS=<dir> to write somewhere else, E2E_PORT=<port> to move the app
 *   node ../docs/guide/build.mjs
 *
 * Her address carries the run's TEST_DOMAIN, so the global sweep takes her
 * away again. Nothing of the seed is used up: her weekend comes with the code
 * she signs up with (#60), and that code is the run's own, bound to a seeded
 * weekend; the seed's codes keep their stock.
 */

/** Where the pictures go: `docs/guide/img`, unless `GUIDE_SHOTS` says otherwise. */
const SHOTS = process.env.GUIDE_SHOTS || fileURLToPath(new URL('../../docs/guide/img', import.meta.url))

/** What the pictures show instead of a fixture's address — the guide is read by members. */
const SHOWN_EMAIL = 'ida.b@beispiel.de'
/** A weekend's code, the kind Nina hands out (seed: STILLE26 brings "Die Stille des Waldes"). */
const SHOWN_INVITE = 'STILLE26'
/** The seeded weekend that code brings, so the chip in the picture has a real retreat's name. */
const WEEKEND = 'Die Stille des Waldes'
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

/** One phone screen, as she sees it. */
async function shot(page: Page, name: string, { keepScroll = false } = {}) {
  mkdirSync(SHOTS, { recursive: true })
  // A step that was scrolled while it was filled in is wound back: the picture starts
  // at the top of the screen, as she finds it.
  if (!keepScroll)
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('*'))
        if (element.scrollTop) element.scrollTop = 0
      window.scrollTo(0, 0)
    })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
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
    // She opens the app from the home screen, as the guide tells her to, on a phone that
    // can do push: the done screen then offers notifications in one tap (#59).
    await stubPush(page, { supported: true, standalone: true, permission: 'default' })
    // The dev server's devtools button would sit in the corner of every picture.
    await page.addInitScript(() => {
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = '#nuxt-devtools-container { display: none !important; }'
        document.head.append(style)
      })
    })

    const email = uniqueEmail('ida')
    // A code of the run's own, bound to the seeded weekend: signing up brings the weekend.
    const [weekend] = await sql<{ id: string }>(
      'select id from public.weekends where title = $1 order by created_at limit 1',
      [WEEKEND],
    )
    const invite = await createInviteCode({ maxUses: 1, weekendId: weekend.id })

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

    // 6 — Wochenenden und Genres: the weekend came with her code (read-only), three genres.
    await expect(
      page.locator('[data-testid="wizard.content"][data-step="weekends-genre"]'),
    ).toBeVisible()
    await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([WEEKEND])
    await expect(page.getByTestId('wizardWeekends.source')).toBeVisible()
    for (const genre of ['literarische-fiktion', 'klassiker', 'biografie-memoir']) {
      await page.getByTestId(`wizardWeekends.genre.${genre}`).click()
    }
    await shot(page, '06-wochenenden-genres')
    // The genres are the lower half of the same step, so they get their own picture,
    // scrolled down to the last one she picked.
    await page.getByTestId('wizardWeekends.genre.biografie-memoir').scrollIntoViewIfNeeded()
    await shot(page, '07-genres', { keepScroll: true })
    await page.getByTestId('wizard.next').click()

    // 7 — Top 3.
    await expect(page.locator('[data-testid="wizard.content"][data-step="top"]')).toBeVisible()
    // A title is entered in the book search's palette (taken as typed here: the function `books` is not served).
    await enterBook(page, 'wizardTop.title', 0, 'Middlemarch')
    await enterBook(page, 'wizardTop.title', 1, 'Die Wand')
    await enterBook(page, 'wizardTop.title', 2, 'Stoner')
    await shot(page, '08-top-3')
    await page.getByTestId('wizard.next').click()

    // 8 — Nicht meins: optional, "Überspringen" is right there.
    await expect(page.locator('[data-testid="wizard.content"][data-step="hate"]')).toBeVisible()
    await enterBook(page, 'wizardHate.title', 0, 'Ratgeber')
    await shot(page, '09-nicht-meins')
    await page.getByTestId('wizard.next').click()

    // 9 — Über mich.
    await expect(page.locator('[data-testid="wizard.content"][data-step="bio"]')).toBeVisible()
    await page
      .getByTestId('wizardBio.text')
      .fill('Ich lese langsam, am liebsten abends. Gerade wieder Middlemarch, zum dritten Mal.')
    await shot(page, '10-ueber-mich')
    await page.getByTestId('wizard.next').click()

    // 10 — Mehr über dich, the seventh and last step, all optional; its button finishes
    // the profile. A little of it, so the picture shows what kind of things go here.
    await expect(page.locator('[data-testid="wizard.content"][data-step="more"]')).toBeVisible()
    // Series and films are searched in TMDB; the guide types three (none, or at least three).
    for (const title of ['Gilmore Girls', 'Fleabag', 'Bridgerton']) await typeScreen(page, 'wizardMore.screen.title', title)
    await enterBook(page, 'wizardMore.sub.title', 0, 'Krieg und Frieden')
    await page.getByTestId('wizardMore.language.de').click()
    await page.getByTestId('wizardMore.drink.tee').click()
    await page.getByTestId('wizardMore.emojis').fill('📚🌲☕')
    await page.getByTestId('wizardMore.hobby.wandern').click()
    await page.getByTestId('wizardMore.hobby.handarbeit').click()
    await expect(page.getByTestId('wizard.next')).toHaveText('Fertig')
    await shot(page, '11-mehr-ueber-dich')
    // The lower half: drink, emojis, hobbies.
    await page.getByTestId('wizardMore.drink.tee').scrollIntoViewIfNeeded()
    await shot(page, '12-mehr-ueber-dich-unten', { keepScroll: true })
    await page.getByTestId('wizard.next').click()

    // 11 — Fertig: her own card, as the others will see it, and under it the one offer
    // to switch notifications on.
    await expect(page).toHaveURL(/\/profil\/assistent\/done$/)
    await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
    await expect(page.getByTestId('wizardDone.push')).toBeVisible()
    await shot(page, '13-fertig')
    // The offer is on the same screen (the card is short), so its own picture is the card
    // and the button under it, not a second copy of the whole screen.
    const offer = page.getByTestId('wizardDone.push')
    await offer.scrollIntoViewIfNeeded()
    const box = await offer.boundingBox()
    const below = await page.getByTestId('wizardDone.toMap').boundingBox()
    if (!box || !below) throw new Error('The offer or its button is not on the screen')
    const margin = 14
    await page.screenshot({
      path: join(SHOTS, '14-benachrichtigungen.png'),
      clip: { x: 0, y: Math.max(0, box.y - margin), width: page.viewportSize()!.width, height: below.y + below.height + margin - Math.max(0, box.y - margin) },
    })
  })
})
