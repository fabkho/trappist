import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { accountExists, createInviteCode, readMailedCode, sql, uniqueEmail } from '../tests/support/stack'

/**
 * Einstellungen, the data export, deleting the account and the legal pages
 * (#21, #22), with members of the test's own (`signUpMember`), each signed in
 * by handing the fixture's session to the page, so no code is mailed per test.
 * Never the seeded dev account.
 *
 * With `SETTINGS_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.SETTINGS_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
}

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

async function prefsOf(member: Member) {
  const [row] = await sql<{ requests: boolean; messages: boolean; accepts: boolean }>(
    'select requests, messages, accepts from public.notification_prefs where profile_id = $1',
    [member.id],
  )
  return row ?? null
}

// ------------------------------------------------------------- the switches

test('the notification switches start on, change at once and stay changed', async ({ page }) => {
  const ida = await signUpMember('Ida Schalterin')
  await signInWithSession(page, ida)
  await openSettings(page)

  const requests = page.getByTestId('settings.pref.requests')
  const messages = page.getByTestId('settings.pref.messages')
  const accepts = page.getByTestId('settings.pref.accepts')
  for (const sw of [requests, messages, accepts]) await expect(sw).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('switch', { name: 'Neue Nachrichten' })).toBeVisible()
  // With a VAPID key (playwright.config.ts) push is offered: the switches hold for every device (#18).
  await expect(page.getByTestId('settings.pushHint')).toContainText('alle Geräte')
  await shot(page, '01-settings')

  // The switch itself, and the row's label: both flip it.
  await messages.click()
  await expect(messages).toHaveAttribute('aria-checked', 'false')
  await page.getByText('Angenommene Anfragen', { exact: true }).click()
  await expect(accepts).toHaveAttribute('aria-checked', 'false')
  await expect.poll(() => prefsOf(ida)).toEqual({ requests: true, messages: false, accepts: false })

  await page.reload()
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
  await expect(requests).toHaveAttribute('aria-checked', 'true')
  await expect(messages).toHaveAttribute('aria-checked', 'false')
  await expect(accepts).toHaveAttribute('aria-checked', 'false')

  await accepts.click()
  await expect.poll(() => prefsOf(ida)).toEqual({ requests: true, messages: false, accepts: true })
  await expect(page.getByTestId('settings.prefFailed')).toHaveCount(0)
})

test('a switch that cannot be saved goes back and says so', async ({ page, context }) => {
  const ida = await signUpMember('Ida Offline')
  await signInWithSession(page, ida)
  await openSettings(page)
  const requests = page.getByTestId('settings.pref.requests')

  await context.setOffline(true)
  await requests.click()
  await expect(page.getByTestId('settings.prefFailed')).toHaveText(
    '„Neue Anfragen“ konnte nicht gespeichert werden. Bitte versuch es noch einmal.',
  )
  await expect(requests).toHaveAttribute('aria-checked', 'true')
  await context.setOffline(false)
  expect(await prefsOf(ida)).toBeNull()
})

// ---------------------------------------------------------------- the export

test('the export downloads her data as JSON, and nothing of the others', async ({ page }) => {
  const [ida, berit] = await Promise.all([signUpMember('Ida Exportiererin'), signUpMember('Berit Andere')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  await createChat(ida.client).send(conversation, 'Hallo Berit, schön dich zu sehen!', newClientId())
  const beritChat = createChat(berit.client)
  await beritChat.send(conversation, 'Hallo Ida!', newClientId())
  await beritChat.setPhone('0151 98765432')
  await beritChat.sharePhone(conversation, newClientId())

  await signInWithSession(page, ida)
  await openSettings(page)
  await expect(page.getByTestId('settings.exportLine')).toContainText('Nichts von anderen Mitgliedern')

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('settings.export').click()])
  expect(download.suggestedFilename()).toMatch(/^bookretreats-daten-\d{4}-\d{2}-\d{2}\.json$/)
  await expect(page.getByTestId('settings.exportLine')).toHaveText(`Gespeichert als ${download.suggestedFilename()}.`)

  const text = await readFile((await download.path())!, 'utf8')
  const data = JSON.parse(text)
  expect(data.format).toBe('trappist-export-1')
  expect(data.account).toMatchObject({ id: ida.id, email: ida.email })
  expect(data.profile.name).toBe('Ida Exportiererin')
  expect(data.connections).toEqual([expect.objectContaining({ member_id: berit.id, state: 'connected' })])
  const messages = data.conversations[0].messages as Array<{ from_me: boolean; kind: string; body: string | null }>
  expect(messages).toContainEqual(expect.objectContaining({ from_me: true, body: 'Hallo Berit, schön dich zu sehen!' }))
  expect(messages).toContainEqual(expect.objectContaining({ from_me: false, body: 'Hallo Ida!' }))
  // Berit's number, shared with Ida, is hers, not Ida's; neither is Berit's address.
  expect(messages).toContainEqual(expect.objectContaining({ from_me: false, kind: 'phone_share', body: null }))
  expect(text).not.toContain('98765432')
  expect(text).not.toContain(berit.email)
  await shot(page, '02-export-done')
})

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
  await shot(page, '03-delete-confirm')
  await submit.click()

  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 15_000 })
  await expect(page.getByTestId('signIn.farewell')).toHaveText(
    'Dein Konto ist gelöscht. Danke, dass du dabei warst. Mach’s gut.',
  )
  await shot(page, '04-farewell')
  expect(await accountExists(ida.email)).toBe(false)
  expect(await sql('select 1 from public.profiles where id = $1', [ida.id])).toEqual([])
  // Nothing of hers is left on the device either.
  const keys = await page.evaluate(() => Object.keys(window.localStorage))
  expect(keys.filter((k) => k.includes(ida.id) || k.endsWith('-auth-token'))).toEqual([])

  // Berit: the conversation stays, read-only, under "Gelöschtes Mitglied".
  const other = await contextFor(browser, berit)
  try {
    await other.page.goto('/inbox')
    const tile = other.page.getByTestId('inbox.conversation').filter({ hasText: 'Gelöschtes Mitglied' })
    await expect(tile).toHaveAttribute('data-departed', 'true')
    await expect(tile.getByTestId('avatar.departed')).toBeVisible()
    await shot(other.page, '05-inbox-departed')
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
    await shot(other.page, '06-chat-departed')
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

// ------------------------------------------------------------ legal pages

test('the legal pages open from settings, also offline', async ({ page, context }) => {
  const ida = await signUpMember('Ida Leserin')
  await signInWithSession(page, ida)
  await openSettings(page)
  for (const id of ['settings.privacy', 'settings.terms', 'settings.imprint']) {
    await expect(page.getByTestId(id)).toBeVisible()
  }
  await expect(page.getByTestId('settings.privacy')).toHaveAttribute('href', '/rechtliches/datenschutz')
  await expect(page.getByTestId('settings.blocked')).toHaveAttribute('href', '/profil/einstellungen/blockiert')
  await expect(page.getByTestId('settings.editProfile')).toHaveAttribute('href', '/profil/bearbeiten')

  // Once the app is loaded, the texts need no network.
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  const pages = [
    { id: 'settings.privacy', slug: 'datenschutz', title: 'Datenschutz', heading: 'Datenschutzerklärung' },
    { id: 'settings.terms', slug: 'nutzungsbedingungen', title: 'Nutzungsbedingungen', heading: 'Nutzungsbedingungen' },
    { id: 'settings.imprint', slug: 'impressum', title: 'Impressum', heading: 'Impressum' },
  ]
  for (const legal of pages) {
    await page.getByTestId(legal.id).click()
    await expect(page).toHaveURL(new RegExp(`/rechtliches/${legal.slug}$`))
    await expect(page.getByTestId('legal.title')).toHaveText(legal.title)
    await expect(page.getByTestId('legal.heading')).toHaveText(legal.heading)
    // Final texts (#47): no draft banner, no placeholder left.
    await expect(page.getByTestId('legal.draft')).toHaveCount(0)
    await expect(page.getByTestId('legal.placeholder')).toHaveCount(0)
    if (legal.slug === 'datenschutz') await shot(page, '07-datenschutz-offline')
    await page.getByTestId('legal.back').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  }
  await context.setOffline(false)
})

test('the privacy policy opens from sign-up over the form, and the pages are open without an account', async ({
  page,
}) => {
  const email = uniqueEmail('e2e-settings-signup')
  await hideDevtools(page)
  await page.goto('/')
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/sign-up$/)
  await page.getByTestId('signUp.inviteCode').fill('RETREAT26')

  const link = page.getByTestId('signUp.privacy')
  await expect(link).toHaveAttribute('href', '/rechtliches/datenschutz')
  await link.click()
  const sheet = page.getByTestId('legal.sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByTestId('legal.heading')).toHaveText('Datenschutzerklärung')
  await expect(sheet.getByTestId('legal.draft')).toHaveCount(0)
  await shot(page, '08-signup-privacy')
  await sheet.getByTestId('legal.sheetClose').click()
  await expect(sheet).toBeHidden()

  // The form is as she left it, and the link did not tick the box.
  await expect(page).toHaveURL(/\/sign-up$/)
  await expect(page.getByTestId('signUp.inviteCode')).toHaveValue('RETREAT26')
  await expect(page.getByTestId('signUp.terms')).not.toBeChecked()

  // Signed out, a legal page is open by its address too.
  await page.goto('/rechtliches/impressum')
  await expect(page.getByTestId('legal.screen')).toHaveAttribute('data-slug', 'impressum')
  await expect(page.getByTestId('legal.heading')).toHaveText('Impressum')
  await page.getByTestId('legal.back').click()
  await expect(page).toHaveURL(/\/sign-in$/)
})
