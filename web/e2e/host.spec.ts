import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { hostId, sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { enterBooks, stubGeoapify, THREE_BOOKS } from './support/wizard'

/**
 * The host needs no weekends (SPEC.md §4.2, docs/parity.md): Nina is the host
 * (`accounts.is_host`) and at every weekend, so the wizard and "Profil
 * bearbeiten" show her one line instead of her weekends (a member's come
 * read-only from her invite code, wizard.spec.ts), and wherever her profile is
 * shown, one line stands instead of her weekend chips.
 *
 * The flow makes a member of its own the host for its length (one host
 * at most: the seed's Nina steps aside and gets her back after the test), so this
 * file runs in its own project after every other flow (playwright.config.ts), never
 * side by side with the Orga flows that need Nina as the host.
 */

/** On `name`, and its form is in (the slide-through has finished), so taps reach it. */
async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

const HOST_LINE = 'Bei allen Volumes dabei, als Gastgeberin'

test.describe('the host herself', () => {
  let host: Member
  let previousHost: string | null = null

  test.beforeAll(async () => {
    host = await signUpMember('Hanna Gastgeberin')
    previousHost = await hostId()
    // Made host server-side, as the README does it (an admin first).
    await sql(`update public.accounts set role = 'admin' where id = $1`, [host.id])
    await sql('update public.accounts set is_host = false where is_host')
    await sql('update public.accounts set is_host = true where id = $1', [host.id])
  })

  /**
   * The seed's Nina comes back: the local stack is shared with every other run and
   * checkout, and a run that stopped in the middle — a failed assertion, a
   * timeout, an interrupted worker — used to leave it without a host at all
   * (issue #99). After each test, and once more when the file is done.
   */
  async function giveHostBack() {
    if (!host) return
    await sql('update public.accounts set is_host = false where id = $1', [host.id])
    if (previousHost) await sql('update public.accounts set is_host = true where id = $1', [previousHost])
  }

  test.afterEach(giveHostBack)
  test.afterAll(giveHostBack)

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
      'Als Gastgeberin bist du bei allen Volumes dabei.',
    )
    await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
    // A genre is still asked of her.
    await page.getByTestId('wizard.next').click()
    await expect(page.getByTestId('wizardWeekends.genreError')).toHaveText('Bitte wähle mindestens ein Genre aus.')
    await expect(page.getByTestId('wizardWeekends.weekendsError')).toHaveCount(0)
    await page.getByTestId('wizardWeekends.genre.lyrik').click()
    await page.getByTestId('wizard.next').click()

    await step(page, 'top')
    await enterBooks(page, 'wizardTop.title', THREE_BOOKS)
    await page.getByTestId('wizard.next').click()

    await step(page, 'hate')
    await page.getByTestId('wizard.tertiary').click()

    await step(page, 'bio')
    await page.getByTestId('wizard.next').click()

    await step(page, 'more')
    await page.getByTestId('wizard.tertiary').click()

    await step(page, 'done')
    await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
    await expect(page.getByTestId('wizardDone.card').getByTestId('profile.weekendsHost')).toHaveText(HOST_LINE)

    // The database agrees: complete, without a single weekend.
    const [row] = await sql<{ completed_at: string | null; weekends: number }>(
      `select p.completed_at,
              (select count(*)::int from public.profile_weekends pw where pw.profile_id = p.id) as weekends
         from public.profiles p where p.id = $1`,
      [host.id],
    )
    expect(row!.completed_at).not.toBeNull()
    expect(row!.weekends).toBe(0)

    // Mein Profil: the line instead of her weekends, in the facts.
    await page.goto('/profil')
    await expect(page.getByTestId('profile.weekendsHost')).toHaveText(HOST_LINE)
    await expect(page.getByTestId('profile.weekends')).toHaveText(HOST_LINE)

    // Profil bearbeiten: „Volumes“ says all of them, there is nothing to redeem, and saving the genres needs no weekend.
    await page.goto('/profil/bearbeiten')
    await expect(page.getByTestId('profileEdit.weekends')).toContainText('Alle')
    await expect(page.getByTestId('profileEdit.genres')).toContainText('Lyrik')
    await expect(page.getByTestId('profileEdit.invite')).toHaveCount(0)
    await page.getByTestId('profileEdit.weekends').click()
    await expect(page.getByTestId('profileEdit.weekendsHost')).toBeVisible()
    await expect(page.getByTestId('profileEdit.weekend')).toHaveCount(0)
    await page.getByTestId('profileEdit.sheet.action').click()
    await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
    await page.getByTestId('profileEdit.genres').click()
    await page.getByTestId('profileEdit.sheet.genres.klassiker').click()
    await page.getByTestId('profileEdit.sheet.action').click()
    await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
    await expect(page).toHaveURL(/\/profil\/bearbeiten$/)
    await expect
      .poll(async () => (await sql<{ genres: string[] }>('select genres from public.profiles where id = $1', [host.id]))[0]!.genres)
      .toEqual(['lyrik', 'klassiker'])
    await expect(page.getByTestId('profile.refusal')).toHaveCount(0)

    // The Orga's member page (she is an admin) says it with its own word, Wochenenden, in place of her weekends.
    await page.goto(`/orga/mitglieder/${host.id}`)
    await expect(page.getByTestId('orgaMember.weekendsHost')).toHaveText('Bei allen Wochenenden dabei, als Gastgeberin')
    await expect(page.getByTestId('orgaMember.weekendAdd')).toHaveCount(0)
  })
})
