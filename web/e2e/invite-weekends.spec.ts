import { mkdirSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { createInviteCode, sql, TEST_INVITE_LABEL } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { createNamedWeekend, signUpThroughScreens, stubGeoapify } from './support/wizard'

/**
 * Weekends come from invite codes, not from the member (SPEC.md §4.1, §4.2,
 * §4.6; docs/parity.md): signing up with a weekend's code brings the weekend
 * into the wizard read-only; "Einladungscode einlösen" in Profil bearbeiten
 * adds another one; the Orga adds and removes weekends on a member (in the
 * Protokoll), and "Neuer Code" has a weekend preselected, with "Ohne
 * Wochenende (nur für die Orga)" as the explicit exception.
 *
 * The Orga here is a member of this run made an admin server-side (not the
 * seed's Nina, whom the other Orga flows sign in). With `INVWE_SHOTS=<dir>`
 * the flows leave screenshots there.
 */

/** The phone's screen as she sees it, with `focus` scrolled into view first. */
async function shot(page: Page, name: string, focus?: Locator) {
  const dir = process.env.INVWE_SHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  if (focus) await focus.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // Let the slide-through and any crossfade finish: a screenshot is a still.
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${dir}/${name}.png` })
}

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

test('signing up with a weekend\'s code shows that weekend in the wizard, read-only', async ({ page }) => {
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

  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizard.title')).toHaveText('Wochenenden und Genres')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await expect(page.getByTestId('wizardWeekends.source')).toBeVisible()
  await page.getByTestId('wizardWeekends.genre.krimi-thriller').click()
  await shot(page, 'wizard-wochenenden-und-genres')
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')
})

test('Profil bearbeiten: her weekends read-only, and another weekend\'s code redeemed', async ({ page }) => {
  const member = await signUpMember('Rieke Einlöserin')
  const filled = await completeMember(member)
  const other = await createNamedWeekend()
  const code = await createInviteCode({ maxUses: 5, weekendId: other.id })
  const orgaCode = await createInviteCode({ maxUses: 5 })
  await signInWithSession(page, member)

  await page.goto('/profil/bearbeiten')
  const weekends = page.getByTestId('profileEdit.weekends')
  await expect(weekends.getByTestId('profileEdit.weekend')).toHaveText([filled.weekendTitle])
  await expect(page.getByTestId('profileEdit.weekends-genre')).toContainText('1 Wochenende')

  // A code that does not exist, then an Orga code without a weekend: refused inline, in German.
  await page.getByTestId('profileEdit.redeemCode').fill('GIBTSNICHT')
  await page.getByTestId('profileEdit.redeemSubmit').click()
  await expect(page.getByTestId('profileEdit.redeemError')).toHaveText('Diesen Einladungscode kennen wir nicht.')
  await page.getByTestId('profileEdit.redeemCode').fill(orgaCode)
  await expect(page.getByTestId('profileEdit.redeemError')).toHaveCount(0)
  await page.getByTestId('profileEdit.redeemSubmit').click()
  await expect(page.getByTestId('profileEdit.redeemError')).toHaveText(
    'Dieser Code gehört zu keinem Wochenende. Frag die Orga nach dem Code deines Wochenendes.',
  )
  await shot(page, 'profil-bearbeiten-einloesen-fehler', page.getByTestId('profileEdit.redeemError'))

  // The other weekend's code: added at once, with a calm line.
  await page.getByTestId('profileEdit.redeemCode').fill(code.toLowerCase())
  await page.getByTestId('profileEdit.redeemSubmit').click()
  await expect(page.getByTestId('profileEdit.redeemDone')).toHaveText(`„${other.title}“ gehört jetzt zu deinem Profil.`)
  await expect(page.getByTestId('profileEdit.redeemCode')).toHaveValue('')
  await expect(weekends.getByTestId('profileEdit.weekend')).toHaveCount(2)
  await expect(weekends.getByTestId('profileEdit.weekend').filter({ hasText: other.title })).toBeVisible()
  await expect(page.getByTestId('profileEdit.weekends-genre')).toContainText('2 Wochenenden')
  await shot(page, 'profil-bearbeiten-einloesen', page.getByTestId('profileEdit.redeemDone'))
  const [row] = await sql<{ n: number }>(
    'select count(*)::int as n from public.profile_weekends where profile_id = $1 and weekend_id = $2',
    [member.id, other.id],
  )
  expect(row!.n).toBe(1)

  // The same code again: already hers.
  await page.getByTestId('profileEdit.redeemCode').fill(code)
  await page.getByTestId('profileEdit.redeemSubmit').click()
  await expect(page.getByTestId('profileEdit.redeemError')).toHaveText('Dieses Wochenende gehört schon zu deinem Profil.')

  // In the section itself the weekends stand read-only next to the genres.
  await page.goto('/profil/bearbeiten/weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(2)
  await expect(page.getByTestId('wizardWeekends.weekend').locator('button')).toHaveCount(0)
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
  await shot(page, 'orga-mitglied-wochenende-waehlen', option)
  // Hers already is not offered again.
  await expect(page.locator(`[data-testid="orgaMember.weekendOption"][data-weekend="${filled.weekendId}"]`)).toHaveCount(0)
  await option.click()
  await expect(group.getByTestId('orgaMember.weekend')).toHaveCount(2)
  await expect(page.getByTestId('orgaMember.weekendOption')).toHaveCount(0)
  await shot(page, 'orga-mitglied-wochenenden', group)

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

test('Neuer Code: the weekend is preselected, "Ohne Wochenende" is the explicit exception', async ({ page }) => {
  const orga = await makeOrga('Olga Orga')
  const weekend = await createNamedWeekend()
  await signInWithSession(page, orga)

  // From the weekend's page: "Einladung für dieses Wochenende".
  await page.goto(`/orga/wochenenden/${weekend.id}`)
  await page.getByTestId('weekend.invite').click()
  await expect(page).toHaveURL(new RegExp(`/orga/einladungen/neu\\?wochenende=${weekend.id}$`))
  await expect(page.getByTestId('inviteNew.weekend')).toHaveValue(weekend.id)
  await expect(page.getByTestId('inviteNew.weekendHint')).toHaveText(
    'Wer sich mit dem Code anmeldet oder ihn im Profil einlöst, hat dieses Wochenende.',
  )
  await page.getByTestId('inviteNew.label').fill(TEST_INVITE_LABEL)
  await shot(page, 'neue-einladung-wochenende', page.getByTestId('inviteNew.weekend'))
  await page.getByTestId('inviteNew.submit').click()
  await expect(page).toHaveURL(/\/orga\/einladungen\/[0-9a-f-]{36}$/)
  await expect(page.getByTestId('invite.weekend')).toHaveText(weekend.title)

  // Without one: chosen on purpose, said what it means.
  await page.goto('/orga/einladungen/neu')
  await expect(page.getByTestId('inviteNew.weekend')).not.toHaveValue('')
  await page.getByTestId('inviteNew.weekend').selectOption({ label: 'Ohne Wochenende (nur für die Orga)' })
  await expect(page.getByTestId('inviteNew.weekendHint')).toHaveText(
    'Ein Code ohne Wochenende gibt keins und lässt sich im Profil nicht einlösen. Für die Orga, z. B. eine neue Organisatorin.',
  )
  await page.getByTestId('inviteNew.label').fill(TEST_INVITE_LABEL)
  await shot(page, 'neue-einladung-ohne-wochenende', page.getByTestId('inviteNew.weekend'))
  await page.getByTestId('inviteNew.submit').click()
  await expect(page).toHaveURL(/\/orga\/einladungen\/[0-9a-f-]{36}$/)
  await expect(page.getByTestId('invite.noWeekend')).toHaveText('Ohne Wochenende (nur für die Orga)')
  await expect(page.getByTestId('invite.weekend')).toHaveCount(0)
})
