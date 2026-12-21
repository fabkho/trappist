import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { accountExists, createInviteCode, readMailedCode, sql } from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * Deleting the account (#21), the one destructive journey: with members of the test's own
 * (`signUpMember`), signed in by handing the fixture's session to the page, so no code is mailed.
 * Never the seeded dev account. What the database does is supabase/tests/account_deletion_test.sql
 * and tests/account.test.ts; the switches, the data export, the update row and push are
 * rules (tests/settings-store.test.ts, supabase/tests/data_export_test.sql, tests/app-update.test.ts,
 * tests/push.test.ts), the legal pages open offline in e2e/shell.spec.ts.
 */

/** The dev server's devtools button would sit over the sheets' footer. */
async function hideDevtools(page: Page) {
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '#nuxt-devtools-container { display: none !important; }'
      document.head.append(style)
    })
  })
}

/** The fixture's session, in the page's localStorage before the app starts. */
async function signInWithSession(page: Page, member: Member) {
  await seedFeatureIntroSeen(page, member.id)
  const { data } = await member.client.auth.getSession()
  if (!data.session) throw new Error('Fixture member has no session')
  member.client.auth.stopAutoRefresh()
  const key = (member.client.auth as unknown as { storageKey: string }).storageKey
  await page.addInitScript(
    ([storageKey, session]) => {
      if (!window.localStorage.getItem(storageKey)) window.localStorage.setItem(storageKey, session)
    },
    [key, JSON.stringify(data.session)] as const,
  )
  await hideDevtools(page)
}

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

async function openSettings(page: Page) {
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
}

// ---------------------------------------------------------------- deleting

test('deleting her account: gone for good, her messages anonymised for Berit, the address free again', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000)
  const [ida, berit] = await Promise.all([signUpMember('Ida Abschied'), signUpMember('Berit Bleibt')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  await createChat(ida.client).send(conversation, 'Ich mache eine Pause von allem.', newClientId())
  await createChat(berit.client).send(conversation, 'Alles Gute dir!', newClientId())

  await signInWithSession(page, ida)
  await openSettings(page)
  await expect(page.getByTestId('settings.visibility')).toBeVisible()
  await expect(page.getByTestId('settings.visible')).toBeVisible()
  await page.getByTestId('settings.deleteAccount').click()
  await expect(page).toHaveURL(/\/profil\/konto-loeschen$/)
  await expect(page.getByTestId('deleteAccount.what')).toContainText('Gelöschtes Mitglied')
  await expect(page.getByTestId('deleteAccount.final')).toHaveText('Das lässt sich nicht rückgängig machen.')

  // Nothing goes before the word is typed.
  const submit = page.getByTestId('deleteAccount.submit')
  await expect(submit).toBeDisabled()
  await page.getByTestId('deleteAccount.confirm').fill('LÖSCHE')
  await expect(submit).toBeDisabled()
  await page.getByTestId('deleteAccount.confirm').fill('löschen')
  await expect(submit).toBeEnabled()
  await submit.click()

  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 15_000 })
  await expect(page.getByTestId('signIn.farewell')).toHaveText(
    'Dein Konto ist gelöscht. Danke, dass du dabei warst. Mach’s gut.',
  )
  expect(await accountExists(ida.email)).toBe(false)
  expect(await sql('select 1 from public.profiles where id = $1', [ida.id])).toEqual([])
  // Nothing of hers is left on the device either.
  const keys = await page.evaluate(() => Object.keys(window.localStorage))
  expect(keys.filter((k) => k.includes(ida.id) || k.endsWith('-auth-token'))).toEqual([])

  // Berit: the conversation stays, read-only, under "Gelöschtes Mitglied".
  const other = await contextFor(browser, berit)
  try {
    await other.page.goto('/friends')
    const tile = other.page.getByTestId('inbox.conversation').filter({ hasText: 'Gelöschtes Mitglied' })
    await expect(tile).toHaveAttribute('data-departed', 'true')
    await expect(tile.getByTestId('avatar.departed')).toBeVisible()
    await tile.getByTestId('inbox.conversationLink').click()
    await expect(other.page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
    await expect(other.page.getByTestId('chat.name')).toHaveText('Gelöschtes Mitglied')
    await expect(other.page.getByTestId('chat.profile')).toHaveAttribute('data-departed', 'true')
    const hers = other.page.getByTestId('chat.message').filter({ hasText: 'Ich mache eine Pause' })
    await expect(hers).toHaveAttribute('data-departed', 'true')
    await expect(hers).not.toHaveAttribute('data-mine', 'true')
    await expect(hers.getByTestId('chat.departedName')).toHaveText('Gelöschtes Mitglied')
    await expect(other.page.getByTestId('chat.message').filter({ hasText: 'Alles Gute dir!' })).toHaveAttribute('data-mine', 'true')
    await expect(other.page.getByTestId('chat.readOnly')).toContainText('Sie hat ihr Konto gelöscht.')
    await expect(other.page.getByTestId('chat.composer')).toHaveCount(0)
    // Opening it read her line: nothing unread is left.
    await expect
      .poll(async () => {
        const [row] = await sql<{ n: string }>(
          'select count(*) as n from public.messages where conversation_id = $1 and sender_id is null and kind <> $2 and read_at is null',
          [conversation, 'system'],
        )
        return Number(row!.n)
      })
      .toBe(0)
  } finally {
    await other.context.close()
  }

  // Her old address no longer signs in: it leads to the invite step, a new account.
  await page.getByTestId('signIn.email').fill(ida.email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/sign-up$/)
  await expect(page.getByTestId('signIn.farewell')).toHaveCount(0)
  await page.getByTestId('signUp.inviteCode').fill(await createInviteCode({ maxUses: 1 }))
  await page.getByTestId('signUp.terms').check()
  await page.getByTestId('signUp.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  await page.getByTestId('verify.code').fill(await readMailedCode(ida.email))
  await expect(page).toHaveURL(/\/profil\/assistent/)
  const [fresh] = await sql<{ id: string; name: string | null; completed_at: Date | null }>(
    'select p.id, p.name, p.completed_at from public.profiles p join auth.users u on u.id = p.id where u.email = $1',
    [ida.email],
  )
  expect(fresh).toBeDefined()
  expect(fresh!.id).not.toBe(ida.id)
  expect(fresh!.name).toBeNull()
  expect(fresh!.completed_at).toBeNull()
})
