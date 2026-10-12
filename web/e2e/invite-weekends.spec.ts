import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { createNamedWeekend, signUpThroughScreens, stubGeoapify } from './support/wizard'

/**
 * Weekends come from invite codes, not from the member (SPEC.md §4.1, §4.2,
 * §4.6; docs/parity.md): signing up with a weekend's code brings the weekend
 * into the wizard read-only; the Orga adds and removes weekends on a member (in
 * the Protokoll). Redeeming a code in Profil bearbeiten and the weekend preselected
 * in "Neuer Code" are rules and a form (tests/profile.test.ts, tests/admin.test.ts).
 *
 * The Orga here is a member of this run made an admin server-side (not the
 * seed's Nina, whom the other Orga flows sign in).
 */

async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

/** A complete member of this run made an admin the way the README says: server-side. */
async function makeOrga(name: string): Promise<Member> {
  const orga = await signUpMember(name)
  await completeMember(orga)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
  return orga
}

test('a weekend from the invite code is no choice in the wizard: it stands on her profile', async ({ page }) => {
  await stubGeoapify(page)
  const weekend = await createNamedWeekend()
  await signUpThroughScreens(page, 'e2e-invwe', { weekendId: weekend.id })

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await page.getByTestId('wizardAbout.name').fill('Wanda Wochenende')
  await page.getByTestId('wizardAbout.birthDate').fill('1988-04-02')
  await page.getByTestId('wizardAbout.city').fill('Freib')
  await page.getByTestId('wizardAbout.cityResult').filter({ hasText: 'Freiburg im Breisgau' }).click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()

  // Genres: the step has no Volumes, neither a picker nor a list; they come with the code.
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizard.title')).toHaveText('Deine Genres')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
  await page.getByTestId('wizardGenres.genre.krimi-thriller').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')

  // Her Volume stands on her profile, by its number and month: the title stays with the Orga.
  await page.goto('/profil')
  await expect(page.getByTestId('profile.weekends')).toHaveText(`Volume ${weekend.volume}`)
})

test('the Orga adds and removes a weekend on a member, and the Protokoll says so', async ({ page }) => {
  const orga = await makeOrga('Orla Orga')
  const member = await signUpMember('Mila Mitglied')
  const filled = await completeMember(member)
  const extra = await createNamedWeekend()
  await signInWithSession(page, orga)

  await page.goto(`/orga/mitglieder/${member.id}`)
  const group = page.getByTestId('orgaMember.weekends')
  await expect(group.getByTestId('orgaMember.weekend')).toHaveCount(1)
  await expect(group.getByTestId('orgaMember.weekend')).toContainText(filled.weekendTitle)

  await page.getByTestId('orgaMember.weekendAdd').click()
  const option = page.locator(`[data-testid="orgaMember.weekendOption"][data-weekend="${extra.id}"]`)
  await expect(option).toBeVisible()
  // Hers already is not offered again.
  await expect(page.locator(`[data-testid="orgaMember.weekendOption"][data-weekend="${filled.weekendId}"]`)).toHaveCount(0)
  await option.click()
  await expect(group.getByTestId('orgaMember.weekend')).toHaveCount(2)
  await expect(page.getByTestId('orgaMember.weekendOption')).toHaveCount(0)

  await group.locator(`[data-testid="orgaMember.weekend"][data-weekend="${filled.weekendId}"]`)
    .getByTestId('orgaMember.weekendRemove').click()
  await expect(group.getByTestId('orgaMember.weekend')).toHaveCount(1)
  await expect(group.getByTestId('orgaMember.weekend')).toContainText(extra.title)
  await expect
    .poll(async () =>
      (await sql<{ weekend_id: string }>('select weekend_id from public.profile_weekends where profile_id = $1', [member.id]))
        .map((r) => r.weekend_id),
    )
    .toEqual([extra.id])

  await page.goto('/orga/protokoll')
  await expect(page.getByText(`hat Mila Mitglied zu „${extra.title}“ hinzugefügt`)).toBeVisible()
  await expect(page.getByText(`hat Mila Mitglied aus „${filled.weekendTitle}“ entfernt`)).toBeVisible()
})
