import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { stubGeoapify } from './support/wizard'

/**
 * The host needs no weekends (SPEC.md §4.2, docs/parity.md): Nina is the host
 * (`accounts.is_host`) and at every weekend, so the wizard and "Profil
 * bearbeiten" show her one line instead of her weekends (a member's come
 * read-only from her invite code, wizard.spec.ts), and wherever her profile is
 * shown, one line stands instead of her weekend chips.
 *
 * The second flow makes a member of its own the host for its length (one host
 * at most: the seed's Nina steps aside and comes back after it), so this file
 * runs in its own project after every other flow (playwright.config.ts), never
 * side by side with the Orga flows that need Nina as the host.
 *
 * With `HOST_SHOTS=<dir>` the flows leave screenshots there.
 */

const SHOTS = process.env.HOST_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  // Let the slide-through and any crossfade finish: a screenshot is a still.
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** On `name`, and its form is in (the slide-through has finished), so taps reach it. */
async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

const HOST_LINE = 'Bei allen Wochenenden dabei, als Gastgeberin'

test('a member sees the host at every weekend on her sheet, not her weekend chips', async ({ page }) => {
  const [nina] = await sql<{ id: string }>(
    `select a.id from public.accounts a join public.profile_weekends pw on pw.profile_id = a.id
      where a.is_host limit 1`,
  )
  // The seed's host picked weekends before; they are not shown.
  expect(nina, 'the seed has a host with weekends').toBeTruthy()

  const member = await signUpMember('Mara Testerin')
  await completeMember(member)
  await signInWithSession(page, member)
  await page.goto(`/karte?mitglied=${nina!.id}`)
  const sheet = page.getByTestId('member.sheet')
  await expect(sheet.getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
  await expect(sheet.getByTestId('profile.weekendsHost')).toHaveText(HOST_LINE)
  await expect(sheet.getByTestId('profile.weekendCount')).toHaveCount(0)
  // Pulled up to large, the line stands where her weekend chips would.
  await page.getByTestId('member.grabber').click()
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await expect(sheet.getByTestId('profile.weekendsHost')).toBeInViewport()
  await shot(page, 'sheet-host')
})

test.describe('the host herself', () => {
  let host: Member
  let previousHost: string | null = null

  test.beforeAll(async () => {
    host = await signUpMember('Hanna Gastgeberin')
    const [current] = await sql<{ id: string }>('select id from public.accounts where is_host')
    previousHost = current?.id ?? null
    // Made host server-side, as the README does it (an admin first).
    await sql(`update public.accounts set role = 'admin' where id = $1`, [host.id])
    await sql('update public.accounts set is_host = false where is_host')
    await sql('update public.accounts set is_host = true where id = $1', [host.id])
  })

  test.afterAll(async () => {
    await sql('update public.accounts set is_host = false where id = $1', [host.id])
    if (previousHost) await sql('update public.accounts set is_host = true where id = $1', [previousHost])
  })

  test('walks the wizard without a weekend, and her profile says she is at all of them', async ({ page }) => {
    await stubGeoapify(page)
    await signInWithSession(page, host)
    await page.goto('/profil/assistent')

    await step(page, 'about')
    await page.getByTestId('wizardAbout.name').fill('Hanna Gastgeberin')
    await page.getByTestId('wizardAbout.birthDate').fill('1984-05-02')
    await page.getByTestId('wizardAbout.city').fill('Freib')
    await page.getByTestId('wizardAbout.cityResult').filter({ hasText: 'Freiburg im Breisgau' }).click()
    await page.getByTestId('wizard.next').click()

    await step(page, 'photo')
    await page.getByTestId('wizard.tertiary').click()

    // Wochenenden und Genres: one line instead of the picker; genres as for everyone.
    await step(page, 'weekends-genre')
    await expect(page.getByTestId('wizardWeekends.host')).toHaveText(
      'Als Gastgeberin bist du bei allen Wochenenden dabei.',
    )
    await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
    await shot(page, 'wizard-weekends-host')
    // A genre is still asked of her.
    await page.getByTestId('wizard.next').click()
    await expect(page.getByTestId('wizardWeekends.genreError')).toHaveText('Bitte wähle mindestens ein Genre aus.')
    await expect(page.getByTestId('wizardWeekends.weekendsError')).toHaveCount(0)
    await page.getByTestId('wizardWeekends.genre.lyrik').click()
    await page.getByTestId('wizard.next').click()

    await step(page, 'top')
    await page.getByTestId('wizardTop.title').first().fill('Emma')
    await page.getByTestId('wizard.next').click()

    await step(page, 'hate')
    await page.getByTestId('wizard.tertiary').click()

    await step(page, 'bio')
    await page.getByTestId('wizard.next').click()

    await step(page, 'more')
    await page.getByTestId('wizard.tertiary').click()

    await step(page, 'done')
    await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
    await expect(page.getByTestId('wizardDone.weekendsHost')).toHaveText(HOST_LINE)

    // The database agrees: complete, without a single weekend.
    const [row] = await sql<{ completed_at: string | null; weekends: number }>(
      `select p.completed_at,
              (select count(*)::int from public.profile_weekends pw where pw.profile_id = p.id) as weekends
         from public.profiles p where p.id = $1`,
      [host.id],
    )
    expect(row!.completed_at).not.toBeNull()
    expect(row!.weekends).toBe(0)

    // Mein Profil: the line instead of the chips.
    await page.goto('/profil')
    await expect(page.getByTestId('profile.weekendsHost')).toHaveText(HOST_LINE)
    await expect(page.getByTestId('profile.weekendCount')).toHaveCount(0)
    await shot(page, 'profile-host')

    // Profil bearbeiten: the same line, and saving the step needs no weekend.
    await page.goto('/profil/bearbeiten')
    await expect(page.getByTestId('profileEdit.weekends-genre')).toContainText('Alle Wochenenden · Lyrik')
    // Nothing to redeem: she is at every weekend.
    await expect(page.getByTestId('profileEdit.weekends')).toHaveCount(0)
    await page.goto('/profil/bearbeiten/weekends-genre')
    await expect(page.getByTestId('wizardWeekends.host')).toBeVisible()
    await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
    await page.getByTestId('wizardWeekends.genre.klassiker').click()
    await page.getByTestId('wizard.next').click()
    await expect(page).toHaveURL(/\/profil$/)
    await expect
      .poll(async () => (await sql<{ genres: string[] }>('select genres from public.profiles where id = $1', [host.id]))[0]!.genres)
      .toEqual(['lyrik', 'klassiker'])
    await expect(page.getByTestId('profile.refusal')).toHaveCount(0)

    // The Orga's member page (she is an admin) shows the same line, in place of her weekends.
    await page.goto(`/orga/mitglieder/${host.id}`)
    await expect(page.getByTestId('orgaMember.weekendsHost')).toHaveText(HOST_LINE)
    await expect(page.getByTestId('orgaMember.weekendAdd')).toHaveCount(0)
  })
})
