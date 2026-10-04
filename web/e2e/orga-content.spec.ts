import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { encode } from 'uqr'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import {
  accountExists,
  createInviteCode,
  emailCooldown,
  mailCount,
  readMailedCode,
  sleep,
  sql,
  TEST_DOMAIN,
  TEST_INVITE_LABEL,
  TEST_WEEKEND_PREFIX,
  uniqueEmail,
} from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * The Orga tab's content (SPEC.md §4.6, #23, #24; docs/parity.md "Orga · Inhalte"):
 * Geburtstage with "Gratulieren", Wochenenden, Einladungen with the QR code; the
 * invite link's prefill on the sign-in and signup screens; the wizard's birthday
 * field; the host's "Gastgeberin" label where members see her.
 *
 * The Orga flows run as the seeded host, Nina (nina@trappist.local, admin and host),
 * signed in once through the screens and the mailed code; every flow reuses that
 * session. Whatever they change is a fixture of this run (a member, a weekend titled
 * `Vitest[<domain>] …`, a code labelled `vitest <domain>`), swept with the run; the
 * Protokoll lines Nina leaves about them go in `afterAll`. With `ORGA_SHOTS=<dir>`
 * the flows leave screenshots there.
 */

const NINA = 'nina@trappist.local'
const SESSION = join(tmpdir(), `trappist-orga-content-e2e-${TEST_DOMAIN}.json`)
const CODE_PREFIX = 'OCT'

async function shot(page: Page, name: string) {
  const dir = process.env.ORGA_SHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  await page.waitForTimeout(400)
  // The whole page, unless the shared stack's leftovers make it a scroll of hundreds of rows.
  const tall = await page.evaluate(() => document.documentElement.scrollHeight > 2400)
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: !tall })
}

/**
 * Signs Nina in through the form. The other Orga suite (or another checkout) may be signing
 * her in at the same moment: the code request can be refused as too soon, or a newer code can
 * replace hers. Either way: wait, then try again.
 */
async function signInNina(page: Page) {
  for (let attempt = 1; ; attempt++) {
    try {
      await emailCooldown()
      const before = await mailCount(NINA)
      await page.goto('/sign-in')
      await page.getByTestId('signIn.email').fill(NINA)
      await page.getByTestId('signIn.submit').click()
      await expect(page).toHaveURL(/\/verify$/, { timeout: 10_000 })
      for (let i = 0; i < 50 && (await mailCount(NINA)) === before; i++) await sleep(200)
      await page.getByTestId('verify.code').fill(await readMailedCode(NINA))
      await expect(page).toHaveURL(/\/karte$/, { timeout: 10_000 })
      return
    } catch (error) {
      if (attempt >= 5) throw error
      await sleep(2_000 + Math.random() * 3_000)
    }
  }
}

/** Today on this machine (the browser's clock is the same), `YYYY-MM-DD`. */
function todayLocal(): { iso: string; year: number; month: number; day: number } {
  const now = new Date()
  const [year, month, day] = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  const pad = (n: number) => String(n).padStart(2, '0')
  return { iso: `${year}-${pad(month)}-${pad(day)}`, year, month, day }
}

/** A complete fixture member whose birthday is today (she turns 30). */
async function birthdayMember(name: string): Promise<Member> {
  const member = await signUpMember(name)
  await completeMember(member)
  const t = todayLocal()
  const day = t.month === 2 && t.day === 29 ? 28 : t.day
  await sql('update public.profiles set birth_date = $1 where id = $2', [
    `${t.year - 30}-${String(t.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    member.id,
  ])
  return member
}

/** The path of the QR's SVG as `ContentQr` draws it, for a value. */
function qrPath(value: string): string {
  const qr = encode(value, { ecc: 'M', border: 0 })
  const parts: string[] = []
  qr.data.forEach((row, y) => row.forEach((dark, x) => dark && parts.push(`M${x} ${y}h1v1h-1z`)))
  return parts.join('')
}

/** A signed-out page in a context of its own (the suite's storage state is Nina's). */
async function signedOutPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

let ninaId = ''

test.describe('Orga · Inhalte, as the host', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000)
    const [nina] = await sql<{ id: string }>('select id from auth.users where email = $1', [NINA])
    ninaId = nina!.id
    writeFileSync(SESSION, JSON.stringify({ cookies: [], origins: [] }))
    const context = await browser.newContext()
    const page = await context.newPage()
    await signInNina(page)
    await context.storageState({ path: SESSION })
    await context.close()
  })

  test.afterAll(async () => {
    // The Protokoll lines about this run's weekends and codes (the seed's stay as they are).
    await sql(
      `delete from public.admin_log
        where actor_id = $1 and (target_label like $2 or target_label like $3)`,
      [ninaId, `${TEST_WEEKEND_PREFIX} %`, `${CODE_PREFIX}%`],
    )
  })

  test.use({ storageState: SESSION })

  test('Geburtstage: today, this week, the month view, the note; a month back and forth', async ({ page }) => {
    const member = await birthdayMember('Greta Geburtstag')
    await page.goto('/orga/geburtstage')
    await expect(page.getByTestId('birthdays.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('shell.title')).toHaveText('Geburtstage')
    await expect(page.getByTestId('shell.back')).toHaveAttribute('href', '/orga')

    const row = page.getByTestId('birthdays.today').locator(`[data-testid="birthdays.row"][data-member-id="${member.id}"]`)
    await expect(row).toContainText('Greta Geburtstag')
    await expect(row).toContainText('Geburtstag, wird 30')
    // Nina is the host: she may congratulate.
    await expect(row.getByTestId('birthdays.congratulate')).toHaveText('Gratulieren')
    await expect(row.getByTestId('orga.rowLink')).toHaveAttribute('href', `/orga/mitglieder/${member.id}`)

    // This week's rows carry the day; every one is within the next six days.
    const t = todayLocal()
    const weekDates = await page.getByTestId('birthdays.week').getByTestId('birthdays.row').evaluateAll((rows) =>
      rows.map((r) => r.getAttribute('data-date')!),
    )
    const sixLater = new Date(Date.UTC(t.year, t.month - 1, t.day + 6)).toISOString().slice(0, 10)
    for (const date of weekDates) expect(date > t.iso && date <= sixLater).toBe(true)
    if (weekDates.length) await expect(page.getByTestId('birthdays.week').getByTestId('birthdays.rowDate').first()).toHaveText(/^(Mo|Di|Mi|Do|Fr|Sa|So), \d{1,2}\. \w+/)

    // The month view: this month, today marked, her face on today.
    const month = page.getByTestId('birthdays.month')
    const key = t.iso.slice(0, 7)
    await expect(month).toHaveAttribute('data-month', key)
    const todayCell = month.locator(`[data-testid="birthdays.day"][data-date="${t.iso}"]`)
    await expect(todayCell).toHaveAttribute('aria-current', 'date')
    await expect(todayCell).toContainText('Greta Geburtstag')
    await expect(page.getByTestId('birthdays.privacy')).toHaveText(
      'Nur die Orga sieht die Geburtstage. Die anderen sehen nur das Alter.',
    )
    await shot(page, 'geburtstage')

    await page.getByTestId('birthdays.nextMonth').click()
    const next = t.month === 12 ? `${t.year + 1}-01` : `${t.year}-${String(t.month + 1).padStart(2, '0')}`
    await expect(month).toHaveAttribute('data-month', next)
    await page.getByTestId('birthdays.prevMonth').click()
    await page.getByTestId('birthdays.prevMonth').click()
    const prev = t.month === 1 ? `${t.year - 1}-12` : `${t.year}-${String(t.month - 1).padStart(2, '0')}`
    await expect(month).toHaveAttribute('data-month', prev)
    await page.getByTestId('birthdays.nextMonth').click()
    await expect(todayCell).toContainText('Greta Geburtstag')
    await month.scrollIntoViewIfNeeded()
    await shot(page, 'geburtstage-monat')
  })

  test('Gratulieren opens the host conversation; her inbox shows Nina with the Gastgeberin label', async ({ page, browser }) => {
    const member = await birthdayMember('Clara Glückwunsch')
    await page.goto('/orga/geburtstage')
    const row = page.getByTestId('birthdays.today').locator(`[data-testid="birthdays.row"][data-member-id="${member.id}"]`)
    await row.getByTestId('birthdays.congratulate').click()
    await expect(page).toHaveURL(/\/inbox\/[0-9a-f-]{36}$/)
    const conversationId = page.url().split('/').pop()!
    await expect(page.getByTestId('chat.name')).toHaveText('Clara Glückwunsch')
    await expect(page.getByText('Die Gastgeberin hat dieses Gespräch begonnen.')).toBeVisible()
    await page.getByTestId('chat.input').fill('Alles Gute zum Geburtstag!')
    await page.getByTestId('chat.send').click()
    await expect(page.getByText('Alles Gute zum Geburtstag!')).toBeVisible()
    await shot(page, 'gratulieren-chat')

    // Her side: no connection, and still the conversation, from Nina, with the label.
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const hers = await context.newPage()
    await signInWithSession(hers, member)
    await hers.goto('/inbox')
    const tile = hers.locator(`[data-testid="inbox.conversation"][data-conversation-id="${conversationId}"]`)
    await expect(tile).toHaveAttribute('data-member-id', ninaId)
    await expect(tile).toContainText('Nina Sommer')
    await expect(tile.getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
    await shot(hers, 'gratulieren-inbox-mitglied')
    await tile.getByTestId('inbox.conversationLink').click()
    await expect(hers).toHaveURL(new RegExp(`/inbox/${conversationId}$`))
    await expect(hers.getByTestId('chat.head').getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
    await expect(hers.getByText('Die Gastgeberin hat dieses Gespräch begonnen.')).toBeVisible()
    await expect(hers.getByText('Alles Gute zum Geburtstag!')).toBeVisible()
    // She answers like in any conversation.
    await hers.getByTestId('chat.input').fill('Danke, Nina!')
    await hers.getByTestId('chat.send').click()
    await expect(hers.getByText('Danke, Nina!')).toBeVisible()
    // Her profile sheet carries the label too.
    await hers.getByTestId('chat.profile').click()
    await expect(hers.getByTestId('member.sheet').getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
    await context.close()
  })

  test('Wochenenden: create (end before start refused), edit, retire with the question, restore', async ({ page }) => {
    const title = `${TEST_WEEKEND_PREFIX} Wald ${randomUUID().slice(0, 6)}`
    await page.goto('/orga/wochenenden')
    await expect(page.getByTestId('weekends.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('weekends.group.upcoming')).toBeVisible()
    await shot(page, 'wochenenden')
    await page.getByTestId('weekends.add').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/neu$/)

    // Empty: every field says what is missing.
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.titleError')).toHaveText('Bitte gib einen Titel ein.')
    await expect(page.getByTestId('weekendForm.locationError')).toHaveText('Bitte gib einen Ort ein.')

    await page.getByTestId('weekendForm.title').fill(title)
    await page.getByTestId('weekendForm.start').fill('2027-06-14')
    await page.getByTestId('weekendForm.end').fill('2027-06-12')
    await page.getByTestId('weekendForm.location').fill('Schwarzwald')
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.endError')).toHaveText('Das Wochenende kann nicht vor seinem Beginn enden.')
    await shot(page, 'wochenende-neu')
    await page.getByTestId('weekendForm.end').fill('2027-06-16')
    await page.getByTestId('weekendForm.save').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/[0-9a-f-]{36}$/)
    const id = page.url().split('/').pop()!
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await expect(page.getByTestId('weekend.summary')).toContainText('14.–16. Juni 2027 · 0 Teilnehmerinnen')
    await expect(page.getByTestId('weekend.attendeesEmpty')).toBeVisible()

    // Edit: the place.
    await page.getByTestId('weekendForm.location').fill('Schwarzwald, Baden-Württemberg')
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.saved')).toHaveText('Gespeichert.')
    const [stored] = await sql<{ location: string; is_active: boolean }>('select location, is_active from public.weekends where id = $1', [id])
    expect(stored).toEqual({ location: 'Schwarzwald, Baden-Württemberg', is_active: true })
    await shot(page, 'wochenende-bearbeiten')

    // Retire: a question first; cancel keeps it.
    await page.getByTestId('weekend.retire').click()
    const question = page.getByTestId('weekend.retireConfirm')
    await expect(question).toContainText(`„${title}“ beenden?`)
    await expect(question).toContainText('Wer es schon in ihrem Profil hat, behält es.')
    await shot(page, 'wochenende-beenden')
    await question.getByTestId('weekend.retireConfirm.cancel').click()
    await expect(question).toBeHidden()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await page.getByTestId('weekend.retire').click()
    await question.getByTestId('weekend.retireConfirm.confirm').click()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'false')
    await expect(page.getByTestId('weekend.retiredBadge')).toHaveText('beendet')
    await expect(page.getByTestId('weekend.actionNote')).toHaveText('Das Wochenende ist beendet.')
    expect((await sql<{ is_active: boolean }>('select is_active from public.weekends where id = $1', [id]))[0]!.is_active).toBe(false)

    // The list has it under "Beendet", with its note.
    await page.getByTestId('shell.back').click()
    const retired = page.getByTestId('weekends.group.retired')
    await expect(retired.locator(`[data-testid="weekends.row"][data-weekend-id="${id}"]`)).toBeVisible()
    await expect(retired).toContainText('Beendete Wochenenden bleiben in den Profilen stehen')

    // Restore.
    await retired.locator(`[data-testid="weekends.row"][data-weekend-id="${id}"]`).click()
    await page.getByTestId('weekend.restore').click()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await page.getByTestId('shell.back').click()
    const row = page.getByTestId('weekends.group.upcoming').locator(`[data-testid="weekends.row"][data-weekend-id="${id}"]`)
    await expect(row).toContainText('14.–16. Juni 2027 · Schwarzwald, Baden-Württemberg')
    await expect(row.getByTestId('weekends.rowCount')).toHaveText('0')
  })

  test('Wochenenden: the attendee list leads to the member', async ({ page }) => {
    const member = await signUpMember('Theresa Teilnehmerin')
    const filled = await completeMember(member)
    await page.goto(`/orga/wochenenden/${filled.weekendId}`)
    await expect(page.getByTestId('weekend.summary')).toContainText('1 Teilnehmerin')
    const attendee = page.locator(`[data-testid="weekend.attendee"][data-member-id="${member.id}"]`)
    await expect(attendee).toContainText('Theresa Teilnehmerin')
    await expect(attendee).toContainText('Freiburg im Breisgau')
    await expect(page.getByTestId('weekend.attendees').getByTestId('orga.groupCount')).toHaveText('1')
    await shot(page, 'wochenende-teilnehmerinnen')
    await attendee.click()
    await expect(page).toHaveURL(new RegExp(`/orga/mitglieder/${member.id}$`))
  })

  test('Einladungen: create a code, its QR encodes the link, share and copy, revoke; signup refuses it', async ({ page, browser, baseURL }) => {
    const code = `${CODE_PREFIX}${randomUUID().slice(0, 6).toUpperCase()}`
    await page.goto('/orga/einladungen')
    await expect(page.getByTestId('invites.screen')).toHaveAttribute('data-status', 'ready')
    // The seed's used-up and revoked codes stand under "Nicht mehr nutzbar".
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]')).toHaveAttribute('data-state', 'revoked')
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]').getByTestId('invites.rowState')).toHaveText('widerrufen')
    await shot(page, 'einladungen')

    await page.getByTestId('invites.add').click()
    await expect(page).toHaveURL(/\/orga\/einladungen\/neu$/)
    await page.getByTestId('inviteNew.label').fill(TEST_INVITE_LABEL)
    // A code of the wrong shape is caught on the device with the database's sentence.
    await page.getByTestId('inviteNew.code').fill('ab')
    await page.getByTestId('inviteNew.submit').click()
    await expect(page.getByTestId('inviteNew.codeError')).toHaveText('Ein Code hat 4 bis 32 Zeichen: Buchstaben, Ziffern und Bindestriche.')
    await page.getByTestId('inviteNew.code').fill(code.toLowerCase())
    await page.getByTestId('inviteNew.maxUses').fill('2')
    await page.getByTestId('inviteNew.maxUsesUp').click()
    await expect(page.getByTestId('inviteNew.maxUses')).toHaveValue('3')
    await shot(page, 'einladung-neu')
    await page.getByTestId('inviteNew.submit').click()

    await expect(page).toHaveURL(/\/orga\/einladungen\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('invite.code')).toHaveText(code)
    await expect(page.getByTestId('invite.state')).toHaveText('aktiv')
    await expect(page.getByTestId('invite.usage')).toHaveText('0 von 3')
    await expect(page.getByTestId('invite.expires')).toHaveText('Kein Ablauf')
    await expect(page.getByTestId('invite.createdBy')).toContainText('Nina Sommer, ')
    await expect(page.getByTestId('invite.joinedEmpty')).toHaveText('Noch niemand.')

    // The QR: an inline SVG of exactly the invite link, drawn module by module.
    const link = `${baseURL}/sign-in?code=${code}`
    const qr = page.getByTestId('invite.qr')
    await expect(qr).toHaveAttribute('data-payload', link)
    await expect(page.getByTestId('invite.qrPath')).toHaveAttribute('d', qrPath(link))
    await expect(page.getByTestId('invite.link')).toHaveText(link.replace(/^https?:\/\//, ''))
    await shot(page, 'einladung-detail')

    // Share: no share sheet in this browser → the link is copied (or says why not).
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }))
    await page.getByTestId('invite.share').click()
    await expect(page.getByTestId('invite.feedback')).toHaveText(/^(Link kopiert\.|Kopieren hat nicht geklappt\..*)$/)
    await page.getByTestId('invite.copy').click()
    await expect(page.getByTestId('invite.feedback')).toHaveText(/^(Kopiert\.|Kopieren hat nicht geklappt\..*)$/)
    // With a share sheet, the link goes to it.
    await page.evaluate(() => {
      const w = window as unknown as { __shared?: unknown }
      Object.defineProperty(navigator, 'share', { value: async (data: unknown) => void (w.__shared = data), configurable: true })
    })
    await page.getByTestId('invite.share').click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared?: { url: string } }).__shared?.url)).toBe(link)

    // Revoke: the question, then the state.
    await page.getByTestId('invite.revoke').click()
    const question = page.getByTestId('invite.revokeConfirm')
    await expect(question).toContainText(`${code} widerrufen?`)
    await shot(page, 'einladung-widerrufen')
    await question.getByTestId('invite.revokeConfirm.confirm').click()
    await expect(page.getByTestId('invite.screen')).toHaveAttribute('data-state', 'revoked')
    await expect(page.getByTestId('invite.state')).toHaveText('widerrufen')
    await expect(page.getByTestId('invite.revoke')).toHaveCount(0)
    await page.getByTestId('shell.back').click()
    await expect(page.locator(`[data-testid="invites.row"][data-code="${code}"]`)).toHaveAttribute('data-state', 'revoked')

    // Whoever scans it now is refused at signup.
    const stranger = await signedOutPage(browser)
    const email = uniqueEmail('revoked')
    await stranger.goto(`/sign-in?code=${code}`)
    await stranger.getByTestId('signIn.email').fill(email)
    await stranger.getByTestId('signIn.submit').click()
    await expect(stranger).toHaveURL(/\/sign-up$/)
    await expect(stranger.getByTestId('signUp.inviteCode')).toHaveValue(code)
    await stranger.getByTestId('signUp.terms').check()
    await stranger.getByTestId('signUp.submit').click()
    await expect(stranger.getByTestId('signUp.error')).toHaveText('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    await stranger.context().close()
  })
})

test.describe('Orga · Inhalte, for members', () => {
  test('an invite link prefills the signup step (still editable); a known address never sees it', async ({ page, browser }) => {
    const code = await createInviteCode({ maxUses: 1 })
    const email = uniqueEmail('prefill')
    await page.goto(`/sign-in?code=${code.toLowerCase()}`)
    await page.getByTestId('signIn.email').fill(email)
    await page.getByTestId('signIn.submit').click()
    await expect(page).toHaveURL(/\/sign-up$/)
    const field = page.getByTestId('signUp.inviteCode')
    await expect(field).toHaveValue(code)
    // Editable: a reload keeps the remembered code, and she may type over it.
    await field.fill('ANDERS')
    await expect(field).toHaveValue('ANDERS')
    await field.fill(code)
    await shot(page, 'anmeldung-code')
    await page.getByTestId('signUp.terms').check()
    await page.getByTestId('signUp.submit').click()
    await expect(page).toHaveURL(/\/verify$/)
    await page.getByTestId('verify.code').fill(await readMailedCode(email))
    await expect(page).toHaveURL(/\/profil\/assistent/)
    expect(await accountExists(email)).toBe(true)

    // A known address goes straight to the code; the link's code plays no part.
    const known = await signUpMember('Ida Bekannt')
    const other = await signedOutPage(browser)
    await emailCooldown()
    await other.goto(`/sign-in?code=${code}`)
    await other.getByTestId('signIn.email').fill(known.email)
    await other.getByTestId('signIn.submit').click()
    await expect(other).toHaveURL(/\/verify$/)
    await other.context().close()
  })

  test('an invite link with a trailing slash keeps its code (Cloudflare Pages adds one for folders)', async ({ page }) => {
    const code = await createInviteCode({ maxUses: 1 })
    await page.goto(`/sign-in/?code=${code}`)
    await expect(page).toHaveURL(new RegExp(`/sign-in\\?code=${code}$`))
    await page.getByTestId('signIn.email').fill(uniqueEmail('slash'))
    await page.getByTestId('signIn.submit').click()
    await expect(page).toHaveURL(/\/sign-up$/)
    await expect(page.getByTestId('signUp.inviteCode')).toHaveValue(code)
  })

  test('the wizard asks for the birthday: the age under it, the note, an out-of-range date refused', async ({ page }) => {
    const member = await signUpMember('Wanda Wizard')
    await signInWithSession(page, member)
    await page.goto('/profil/assistent')
    await expect(page.locator('[data-testid="wizard.content"][data-step="about"]')).toBeVisible()
    const field = page.getByTestId('wizardAbout.birthDate')
    await expect(page.getByText('Geburtstag', { exact: true })).toBeVisible()
    await expect(field).toHaveAttribute('type', 'date')
    await expect(page.getByTestId('wizardAbout.birthDateNote')).toHaveText(
      'Nur die Orga sieht dein Datum, die anderen sehen dein Alter.',
    )
    const range = await field.evaluate((el: HTMLInputElement) => ({ min: el.min, max: el.max }))
    const t = todayLocal()
    expect(range.max).toBe(`${t.year - 18}-${t.iso.slice(5)}`.replace(/-02-29$/, '-02-28'))

    // Ten years old: refused on the device with the database's sentence.
    await field.fill(`${t.year - 10}-01-01`)
    await page.getByTestId('wizard.next').click()
    await expect(page.getByTestId('wizardAbout.birthDateError')).toHaveText(
      'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
    )
    await shot(page, 'wizard-geburtstag-fehler')
    await field.fill('1997-01-01')
    await expect(page.getByTestId('wizardAbout.birthDateError')).toHaveCount(0)
    const age = t.year - 1997
    await expect(page.getByTestId('wizardAbout.birthDateHint')).toHaveText(`Damit bist du ${age}.`)
    await shot(page, 'wizard-geburtstag')
  })

  test('the map announces the host as "Nina Sommer, Gastgeberin, Kassel"', async ({ page }) => {
    const member = await signUpMember('Mara Karte')
    await completeMember(member)
    await page.route('https://tiles.openfreemap.org/**', async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/planet') {
        await route.fulfill({
          json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/stub/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 },
          headers: { 'access-control-allow-origin': '*' },
        })
        return
      }
      await route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf', headers: { 'access-control-allow-origin': '*' } })
    })
    // Only Nina and her on the map, so no cluster swallows the face.
    await page.route('**/rest/v1/rpc/map_members', async (route) => {
      const response = await route.fetch()
      const rows = (await response.json()) as { is_me: boolean; is_host: boolean }[]
      await route.fulfill({ response, json: rows.filter((row) => row.is_me || row.is_host) })
    })
    await signInWithSession(page, member)
    await page.goto('/karte')
    await expect(page.getByTestId('karte.markerMe')).toBeVisible()
    const nina = page.getByRole('button', { name: 'Nina Sommer, Gastgeberin, Kassel', exact: true })
    await expect(nina).toBeVisible()
    await nina.click()
    await expect(page.getByTestId('member.sheet').getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
    await shot(page, 'karte-gastgeberin')
  })
})
