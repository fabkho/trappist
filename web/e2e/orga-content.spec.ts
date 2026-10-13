import { writeFileSync } from 'node:fs'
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
 * Geburtstage with "Gratulieren" (and the host's "Gastgeberin" label where the member
 * sees her), Wochenenden, Einladungen with the QR code, and the invite link's prefill on
 * the sign-in and signup screens. The birthday range, the trailing slash of an invite
 * link and the host's label on the map are rules (tests/profile-rules.test.ts,
 * tests/route-guard.test.ts, tests/admin.test.ts).
 *
 * The Orga flows run as the seeded host, Nina (nina@trappist.local, admin and host),
 * signed in once through the screens and the mailed code; every flow reuses that
 * session. Whatever they change is a fixture of this run (a member, a weekend titled
 * `Vitest[<domain>] …`, a code labelled `vitest <domain>`), swept with the run; the
 * Protokoll lines Nina leaves about them go in `afterAll`.
 */

const NINA = 'nina@trappist.local'
const SESSION = join(tmpdir(), `trappist-orga-content-e2e-${TEST_DOMAIN}.json`)
const CODE_PREFIX = 'OCT'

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
        where actor_id = $1
          and (target_id in (select id from public.weekends where location like $2) or target_label like $3)`,
      [ninaId, `${TEST_WEEKEND_PREFIX} %`, `${CODE_PREFIX}%`],
    )
  })

  test.use({ storageState: SESSION })

  test('Geburtstage: today, this week, the month view; Gratulieren opens the host conversation, her inbox shows Nina as Gastgeberin', async ({ page, browser }) => {
    const member = await birthdayMember('Greta Geburtstag')
    await page.goto('/orga/geburtstage')
    await expect(page.getByTestId('birthdays.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('shell.title')).toHaveText('Geburtstage')
    await expect(page.getByTestId('shell.back')).toBeVisible()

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
      'Das Jahr sieht nur die Orga. Die anderen sehen Alter, Tag und Monat.',
    )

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

    // Gratulieren opens the host conversation.
    await page.goto('/orga/geburtstage')
    await row.getByTestId('birthdays.congratulate').click()
    await expect(page).toHaveURL(/\/friends\/[0-9a-f-]{36}$/)
    const conversationId = page.url().split('/').pop()!
    await expect(page.getByTestId('chat.name')).toHaveText('Greta Geburtstag')
    await expect(page.getByText('Die Gastgeberin hat dieses Gespräch begonnen.')).toBeVisible()
    await page.getByTestId('chat.input').fill('Alles Gute zum Geburtstag!')
    await page.getByTestId('chat.send').click()
    await expect(page.getByText('Alles Gute zum Geburtstag!')).toBeVisible()

    // Her side: no connection, and still the conversation, from Nina, with the label.
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const hers = await context.newPage()
    await signInWithSession(hers, member)
    await hers.goto('/friends')
    const tile = hers.locator(`[data-testid="inbox.conversation"][data-conversation-id="${conversationId}"]`)
    await expect(tile).toHaveAttribute('data-member-id', ninaId)
    await expect(tile).toContainText('Nina Sommer')
    await expect(tile.getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
    await tile.getByTestId('inbox.conversationLink').click()
    await expect(hers).toHaveURL(new RegExp(`/friends/${conversationId}$`))
    await expect(hers.getByTestId('chat.profile').getByTestId('member.hostBadge')).toHaveText('Gastgeberin')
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
    const place = `${TEST_WEEKEND_PREFIX} Wald ${randomUUID().slice(0, 6)}`
    const [{ top }] = await sql<{ top: number }>('select coalesce(max(volume), 0)::int as top from public.weekends')
    let title = ''
    await page.goto('/orga/wochenenden')
    await expect(page.getByTestId('weekends.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('weekends.group.upcoming')).toBeVisible()
    await page.getByTestId('weekends.add').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/neu$/)

    // No title field: the Volume is prefilled with the next free number.
    await expect(page.getByTestId('weekendForm.title')).toHaveCount(0)
    // Other runs may add a weekend meanwhile, so the prefill is at least the next number after `top`.
    await expect(page.getByTestId('weekendForm.volume')).not.toHaveValue('')
    const prefilled = Number(await page.getByTestId('weekendForm.volume').inputValue())
    expect(prefilled).toBeGreaterThan(top)
    // The flow then writes under a number of its own, far above anything the others take: the
    // prefill is max + 1 as read when the form opened, and a flow running beside this one
    // (a signup that creates its weekend) can take that very number before Save (a refused save
    // stayed on /neu in the 1.13.0 release run). Others always take max + 1, which never lands on
    // this one, and the sweep clears the weekend with the rest.
    const volume = 7000 + Math.floor(Math.random() * 900)
    await page.getByTestId('weekendForm.volume').fill(String(volume))
    title = `Volume ${volume}`

    // Empty: every field says what is missing.
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.locationError')).toHaveText('Bitte gib einen Ort ein.')

    await page.getByTestId('weekendForm.start').fill('2027-06-14')
    await page.getByTestId('weekendForm.end').fill('2027-06-12')
    await page.getByTestId('weekendForm.location').fill(place)
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.endError')).toHaveText('Das Wochenende kann nicht vor seinem Beginn enden.')
    await page.getByTestId('weekendForm.end').fill('2027-06-16')
    await page.getByTestId('weekendForm.save').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/[0-9a-f-]{36}$/)
    const id = page.url().split('/').pop()!
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await expect(page.getByTestId('weekend.summary')).toContainText('14.–16. Juni 2027 · 0 Teilnehmerinnen')
    await expect(page.getByTestId('weekend.attendeesEmpty')).toBeVisible()

    // Edit: the place.
    await page.getByTestId('weekendForm.location').fill(`${place}, Baden-Württemberg`)
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.saved')).toHaveText('Gespeichert.')
    const [stored] = await sql<{ location: string; is_active: boolean }>('select location, is_active from public.weekends where id = $1', [id])
    expect(stored).toEqual({ location: `${place}, Baden-Württemberg`, is_active: true })

    // Retire: a question first; cancel keeps it.
    await page.getByTestId('weekend.retire').click()
    const question = page.getByTestId('weekend.retireConfirm')
    await expect(question).toContainText(`„${title}“ beenden?`)
    await expect(question).toContainText('Wer es schon in ihrem Profil hat, behält es.')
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
    await expect(row).toContainText(`14.–16. Juni 2027 · ${place}, Baden-Württemberg`)
    await expect(row.getByTestId('weekends.rowCount')).toHaveText('0')

    // Delete for good: only a retired weekend offers it; the question names what goes; its Volume is free again.
    await row.click()
    await expect(page.getByTestId('weekend.delete')).toHaveCount(0)
    await page.getByTestId('weekend.retire').click()
    await page.getByTestId('weekend.retireConfirm').getByTestId('weekend.retireConfirm.confirm').click()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'false')
    await sql(`insert into public.invite_codes (code, label, max_uses, weekend_id) values ($1, 'e2e', 3, $2)`, [
      `DEL${randomUUID().slice(0, 6).toUpperCase()}`, id,
    ])
    await page.reload()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'false')
    await page.getByTestId('weekend.delete').click()
    const gone = page.getByTestId('weekend.deleteConfirm')
    await expect(gone).toContainText(`„${title}“ löschen?`)
    await expect(gone).toContainText(`${title} wird endgültig gelöscht, mit 1 Einladungscode. 0 Mitglieder verlieren es aus ihren Volumes.`)
    await gone.getByTestId('weekend.deleteConfirm.cancel').click()
    await expect(gone).toBeHidden()
    await page.getByTestId('weekend.delete').click()
    await gone.getByTestId('weekend.deleteConfirm.confirm').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden$/)
    await expect(page.locator(`[data-testid="weekends.row"][data-weekend-id="${id}"]`)).toHaveCount(0)
    expect(await sql('select 1 from public.weekends where id = $1', [id])).toHaveLength(0)
    expect(await sql('select 1 from public.invite_codes where weekend_id = $1', [id])).toHaveLength(0)

    // The number is free: typed by hand, the form takes it; a taken one reads well.
    await page.getByTestId('weekends.add').click()
    await page.getByTestId('weekendForm.volume').fill(String(volume))
    await page.getByTestId('weekendForm.start').fill('2027-07-02')
    await page.getByTestId('weekendForm.end').fill('2027-07-04')
    await page.getByTestId('weekendForm.location').fill(place)
    await page.getByTestId('weekendForm.save').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    expect((await sql<{ volume: number }>('select volume from public.weekends where id = $1', [page.url().split('/').pop()!]))[0]!.volume).toBe(volume)
    await page.getByTestId('shell.back').click()
    await page.getByTestId('weekends.add').click()
    await page.getByTestId('weekendForm.volume').fill(String(volume))
    await page.getByTestId('weekendForm.start').fill('2027-08-02')
    await page.getByTestId('weekendForm.end').fill('2027-08-04')
    await page.getByTestId('weekendForm.location').fill(place)
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.volumeError')).toHaveText('Diese Volume-Nummer hat schon ein anderes Wochenende. Bitte wähle eine andere.')
  })

  test('Einladungen: create a code, its QR encodes the link, share and copy, revoke; signup refuses it', async ({ page, browser, baseURL }) => {
    const code = `${CODE_PREFIX}${randomUUID().slice(0, 6).toUpperCase()}`
    await page.goto('/orga/einladungen')
    await expect(page.getByTestId('invites.screen')).toHaveAttribute('data-status', 'ready')
    // The seed's used-up and revoked codes stand under "Nicht mehr nutzbar".
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]')).toHaveAttribute('data-state', 'revoked')
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]').getByTestId('invites.rowState')).toHaveText('widerrufen')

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
})
