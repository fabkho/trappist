import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createChat, newClientId } from '../app/data/chat'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { accountExists, createInviteCode, readMailedCode, sql } from '../tests/support/stack'

/**
 * Einstellungen, the data export, deleting the account and the legal pages
 * (#21, #22), with members of the test's own (`signUpMember`), each signed in
 * by handing the fixture's session to the page, so no code is mailed per test.
 * Never the seeded dev account. A switch that cannot be saved is a rule
 * (tests/settings-store.test.ts); the legal pages being open signed out is the route
 * guard's (tests/route-guard.test.ts).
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

test('the switches start on, change at once and stay changed', async ({ page }) => {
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

  // „In Vorschlägen erscheinen“: on, off at once, and off after a reload.
  const inSuggestions = page.getByTestId('settings.inSuggestions')
  const stored = async () =>
    (await sql<{ in_suggestions: boolean }>('select in_suggestions from public.accounts where id = $1', [ida.id]))[0]?.in_suggestions
  await expect(inSuggestions).toHaveAttribute('aria-checked', 'true')
  await inSuggestions.click()
  await expect(inSuggestions).toHaveAttribute('aria-checked', 'false')
  await expect.poll(stored).toBe(false)
  await page.reload()
  await expect(inSuggestions).toHaveAttribute('aria-checked', 'false')

  // Under the last group: „Version x.y.z · Was ist neu“ opens the German note, Fertig closes it. A first
  // start only remembers the version (no sheet by itself); the update rules are tests/whats-new.test.ts.
  const version = page.getByTestId('settings.whatsNew')
  await expect(version).toHaveText(/^Version \d+\.\d+\.\d+ · Was ist neu$/)
  await expect(page.getByTestId('whatsNew.notes')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('bookretreats.whatsNew'))).toMatch(/^\d+\.\d+\.\d+$/)
  await version.click()
  await expect(page.getByTestId('whatsNew.notes')).toBeVisible()
  await expect(page.getByTestId('whatsNew.item').first()).toBeVisible()
  await page.getByTestId('whatsNew.action').click()
  await expect(page.getByTestId('whatsNew.notes')).toHaveCount(0)
})

// ------------------------------------------------------------- a new version

// A new release of the installed app (docs/parity.md, „App-Update“): the page compares its build id with the
// one the server deploys (`/_nuxt/builds/latest.json`; `nuxt dev` has no service worker, so this is the
// signal a flow can drive — the worker's own `waiting` state is tests/app-update.test.ts). A new version
// raises „Neue Version verfügbar“, but never over a text field with the cursor; „Später“ puts it away until
// the app starts again; Einstellungen shows the version and looks on request.
test('a new version: the sheet waits for the cursor to leave, Später holds until the next start, Einstellungen checks', async ({ page }) => {
  const ida = await signUpMember('Ida Aktualisiererin')
  await signInWithSession(page, ida)

  let deployed: string | null = 'other-build'
  await page.route(/\/_nuxt\/builds\/latest\.json/, (route) =>
    deployed ? route.fulfill({ json: { id: deployed, timestamp: Date.now() } }) : route.continue(),
  )
  // Somebody typing when the app starts: a text field with the cursor (until the flow takes it away).
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      if (!localStorage.getItem('e2e.noProbe')) {
        const probe = document.createElement('input')
        probe.dataset.testid = 'e2e.probe'
        document.body.append(probe)
        probe.focus()
      }
    })
  })
  await openSettings(page)

  // The look found a new build; the cursor is in a field, so the sheet holds back …
  const sheet = page.getByTestId('update')
  await expect(page.getByTestId('settings.updateLine')).toHaveAttribute('data-result', 'available')
  await expect(page.getByTestId('e2e.probe')).toBeFocused()
  await page.waitForTimeout(2_500)
  await expect(sheet).toHaveCount(0)
  // … and rises once the cursor has left.
  await page.getByTestId('e2e.probe').blur()
  await expect(sheet).toBeVisible()
  await expect(page.getByTestId('update.sheetTitle')).toHaveText('Neue Version verfügbar')
  await expect(page.getByTestId('update.apply')).toHaveText('Jetzt aktualisieren')

  // Später: gone for this visit, the line in Einstellungen still says so and brings it back.
  await page.getByTestId('update.later').click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByTestId('settings.updateLine')).toContainText('Es gibt eine neue Version.')
  await page.getByTestId('settings.showUpdate').click()
  await expect(sheet).toBeVisible()
  await page.getByTestId('update.later').click()
  await expect(sheet).toHaveCount(0)

  // The next start asks again (nothing is typing now).
  await page.evaluate(() => localStorage.setItem('e2e.noProbe', '1'))
  await page.reload()
  await expect(sheet).toBeVisible()
  await page.getByTestId('update.later').click()

  // The running version and a look on request: the build is current → the answer; a new one → the sheet.
  await expect(page.getByTestId('settings.appVersion')).toHaveText(/^App-Version\s*\d+\.\d+\.\d+$/)
  deployed = null // the real file: the dev server's own build id, the one running
  await page.getByTestId('settings.checkUpdate').click()
  await expect(page.getByTestId('settings.updateLine')).toHaveText('Du hast die neueste Version.')
  await expect(sheet).toHaveCount(0)
  deployed = 'newer-build'
  await page.getByTestId('settings.checkUpdate').click()
  await expect(sheet).toBeVisible()

  // „Jetzt aktualisieren“ reloads the page (no worker in dev, so it is a plain reload).
  await page.evaluate(() => ((window as unknown as { __before: number }).__before = 1))
  await page.getByTestId('update.apply').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __before?: number }).__before)).toBeUndefined()
  deployed = null
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
  await expect(sheet).toHaveCount(0)

  // „Neu laden“, the hard fallback, reloads without asking.
  await page.evaluate(() => ((window as unknown as { __before: number }).__before = 1))
  await page.getByTestId('settings.reload').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __before?: number }).__before)).toBeUndefined()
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
    await expect(page.locator('[data-top-bar] h1')).toHaveText(legal.title)
    await expect(page.getByTestId('legal.heading')).toHaveText(legal.heading)
    // Final texts (#47): no draft banner, no placeholder left.
    await expect(page.getByTestId('legal.draft')).toHaveCount(0)
    await expect(page.getByTestId('legal.placeholder')).toHaveCount(0)
    await page.getByTestId('legal.back').click()
    await expect(page).toHaveURL(/\/profil\/einstellungen$/)
  }
  await context.setOffline(false)
})
